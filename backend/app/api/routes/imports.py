from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.database import ensure_utc, get_db
from app.core.permissions import require_permission
from app.models import ImportBatch, ImportProfile, ImportRow, User
from app.services.audit import log_event
from app.services.import_engine import (
    build_batch_errors_xlsx,
    build_standard_template_xlsx,
    confirm_import_batch,
    handle_upload,
    remap_and_revalidate,
)

router = APIRouter(prefix="/imports", tags=["Bulk Excel Import"])


class RemapRequest(BaseModel):
    column_mapping: Dict[str, Any]
    header_row: int = 1
    layout_mode: str = "FLAT_ROW"
    defaults: Dict[str, Any] = {}
    forced_carrier_id: Optional[str] = None
    save_profile_name: Optional[str] = None


class ConfirmRequest(BaseModel):
    include_duplicates: bool = False
    commit_mode: Optional[str] = None


def _serialize_batch(b: ImportBatch) -> dict:
    return {
        "id": b.id,
        "original_filename": b.original_filename,
        "file_sha256": b.file_sha256,
        "file_size_bytes": b.file_size_bytes,
        "uploaded_by": b.uploader.full_name if b.uploader else b.uploaded_by,
        "uploaded_at": ensure_utc(b.uploaded_at).isoformat() if b.uploaded_at else None,
        "profile_id": b.profile_id,
        "detected_carrier": b.detected_carrier.name if b.detected_carrier else None,
        "commit_mode": b.commit_mode,
        "status": b.status,
        "total_rows": b.total_rows,
        "valid_rows": b.valid_rows,
        "duplicate_rows": b.duplicate_rows,
        "success_rows": b.success_rows,
        "failed_rows": b.failed_rows,
        "detected_headers": b.detected_headers or [],
        "applied_mapping": b.applied_mapping or {},
        "confirmed_at": ensure_utc(b.confirmed_at).isoformat() if b.confirmed_at else None,
    }


@router.get("/template")
def download_standard_template(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    data = build_standard_template_xlsx(db)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="NLG_Standard_Rate_Import_Template.xlsx"'},
    )


@router.get("")
def list_import_batches(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    rows = (
        db.query(ImportBatch)
        .options(joinedload(ImportBatch.uploader), joinedload(ImportBatch.detected_carrier))
        .order_by(ImportBatch.uploaded_at.desc())
        .limit(100)
        .all()
    )
    return {"items": [_serialize_batch(b) for b in rows]}


@router.get("/profiles")
def list_import_profiles(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    profs = db.query(ImportProfile).order_by(ImportProfile.name.asc(), ImportProfile.profile_version.desc()).all()
    return {
        "items": [
            {
                "id": p.id,
                "name": p.name,
                "profile_kind": p.profile_kind,
                "carrier_id": p.carrier_id,
                "profile_version": p.profile_version,
                "layout_mode": p.layout_mode,
                "header_detection": p.header_detection,
                "column_mappings": p.column_mappings,
                "defaults": p.defaults,
                "is_active": p.is_active,
            }
            for p in profs
        ]
    }


@router.post("/upload", status_code=201)
async def upload_excel_batch(
    file: UploadFile = File(...),
    profile_id: Optional[str] = Form(default=None),
    carrier_id: Optional[str] = Form(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    data = await file.read()
    batch = handle_upload(
        db,
        filename=file.filename or "upload.xlsx",
        file_bytes=data,
        actor=user,
        profile_id=profile_id or None,
        carrier_id=carrier_id or None,
    )
    batch = db.query(ImportBatch).options(joinedload(ImportBatch.uploader), joinedload(ImportBatch.detected_carrier)).filter(ImportBatch.id == batch.id).first()
    return _serialize_batch(batch)


@router.get("/{batch_id}/preview")
def preview_import_batch(
    batch_id: str,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    batch = db.query(ImportBatch).options(joinedload(ImportBatch.uploader), joinedload(ImportBatch.detected_carrier)).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")
    q = db.query(ImportRow).filter(ImportRow.batch_id == batch_id)
    if status_filter:
        q = q.filter(ImportRow.validation_status == status_filter.upper())
    rows = q.order_by(ImportRow.source_row_no.asc()).limit(500).all()
    return {
        "batch": _serialize_batch(batch),
        "rows": [
            {
                "id": r.id,
                "sheet_name": r.sheet_name,
                "source_row_no": r.source_row_no,
                "validation_status": r.validation_status,
                "errors": r.errors,
                "duplicate_of_version_id": r.duplicate_of_version_id,
                "created_rate_version_id": r.created_rate_version_id,
                "normalized_payload": r.normalized_payload,
                "raw_payload": r.raw_payload,
            }
            for r in rows
        ],
    }


@router.put("/{batch_id}/mapping")
def remap_batch(
    batch_id: str,
    payload: RemapRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    batch = remap_and_revalidate(
        db,
        batch_id=batch_id,
        column_mapping=payload.column_mapping,
        header_row=payload.header_row,
        layout_mode=payload.layout_mode,
        defaults=payload.defaults,
        forced_carrier_id=payload.forced_carrier_id,
        save_profile_name=payload.save_profile_name,
        actor=user,
    )
    batch = db.query(ImportBatch).options(joinedload(ImportBatch.uploader), joinedload(ImportBatch.detected_carrier)).filter(ImportBatch.id == batch.id).first()
    return _serialize_batch(batch)


@router.post("/{batch_id}/confirm")
def confirm_batch(
    batch_id: str,
    payload: ConfirmRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    batch = confirm_import_batch(
        db,
        batch_id=batch_id,
        include_duplicates=payload.include_duplicates,
        commit_mode=payload.commit_mode,
        actor=user,
    )
    batch = db.query(ImportBatch).options(joinedload(ImportBatch.uploader), joinedload(ImportBatch.detected_carrier)).filter(ImportBatch.id == batch.id).first()
    return _serialize_batch(batch)


@router.post("/{batch_id}/cancel")
def cancel_batch(
    batch_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    batch = db.query(ImportBatch).filter(ImportBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")
    if batch.status in ("CONFIRMED", "PARTIALLY_IMPORTED"):
        raise HTTPException(status_code=400, detail="Confirmed batch cannot be cancelled")
    batch.status = "CANCELLED"
    log_event(db, action="IMPORT_CANCEL", entity_type="import_batches", entity_id=batch.id, actor_user_id=user.id)
    db.commit()
    return {"id": batch.id, "status": batch.status}


@router.get("/{batch_id}/errors.xlsx")
def download_batch_errors(
    batch_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("rate:import")),
):
    data = build_batch_errors_xlsx(db, batch_id)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="NLG_Import_Validation_{batch_id[:8]}.xlsx"'},
    )
