from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.permissions import require_permission
from app.models import (
    Carrier,
    CarrierAlias,
    ChargeType,
    Commodity,
    Currency,
    EquipmentType,
    LoadPortAgent,
    Port,
    PortAlias,
    RateCategory,
    User,
)
from app.services.audit import log_event
from app.services.master_data_seed import normalize_key

router = APIRouter(prefix="/masters", tags=["Masters"])


# --- Schemas ---
class CarrierCreate(BaseModel):
    name: str
    scac_code: Optional[str] = None
    carrier_type: Optional[str] = "UNKNOWN"
    website: Optional[str] = None
    notes: Optional[str] = None
    is_verified: bool = True


class CarrierUpdate(BaseModel):
    name: Optional[str] = None
    scac_code: Optional[str] = None
    carrier_type: Optional[str] = None
    website: Optional[str] = None
    notes: Optional[str] = None
    is_verified: Optional[bool] = None
    is_active: Optional[bool] = None


class AliasCreate(BaseModel):
    alias: str
    country_hint: Optional[str] = None


class PortCreate(BaseModel):
    name: str
    country: str
    country_iso2: Optional[str] = None
    region_group: Optional[str] = None
    unlocode: Optional[str] = None
    location_type: str = "SEAPORT"
    notes: Optional[str] = None
    is_verified: bool = True


class PortUpdate(BaseModel):
    name: Optional[str] = None
    country: Optional[str] = None
    country_iso2: Optional[str] = None
    region_group: Optional[str] = None
    unlocode: Optional[str] = None
    location_type: Optional[str] = None
    notes: Optional[str] = None
    is_verified: Optional[bool] = None
    is_active: Optional[bool] = None


class SimpleMasterCreate(BaseModel):
    code: str
    name: str
    is_restricted: Optional[bool] = True
    default_basis: Optional[str] = "UNKNOWN"
    teu_factor: Optional[float] = 1.0


class LoadPortAgentCreate(BaseModel):
    name: str
    country: Optional[str] = None
    contact_info: Optional[str] = None
    notes: Optional[str] = None


class LoadPortAgentUpdate(BaseModel):
    name: Optional[str] = None
    country: Optional[str] = None
    contact_info: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None


# --- Carriers ---
@router.get("/carriers")
def list_carriers(
    q: Optional[str] = Query(default=None),
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:read")),
):
    query = db.query(Carrier).options(joinedload(Carrier.aliases))
    if not include_inactive:
        query = query.filter(Carrier.is_active.is_(True))
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(Carrier.name.ilike(like), Carrier.scac_code.ilike(like)))
    rows = query.order_by(Carrier.name.asc()).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "scac_code": c.scac_code,
            "carrier_type": c.carrier_type,
            "website": c.website,
            "notes": c.notes,
            "is_verified": c.is_verified,
            "is_active": c.is_active,
            "aliases": [{"id": a.id, "alias": a.alias} for a in c.aliases],
        }
        for c in rows
    ]


@router.post("/carriers", status_code=201)
def create_carrier(
    payload: CarrierCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    nk = normalize_key(payload.name)
    if not nk:
        raise HTTPException(status_code=400, detail="Carrier name is required")
    if db.query(Carrier).filter(Carrier.normalized_name == nk).first():
        raise HTTPException(status_code=409, detail=f"Duplicate carrier name: '{payload.name}'")
    scac = payload.scac_code.strip().upper() if payload.scac_code else None
    if scac and db.query(Carrier).filter(Carrier.scac_code == scac).first():
        raise HTTPException(status_code=409, detail=f"SCAC code already exists: '{scac}'")
    c = Carrier(
        name=payload.name.strip(),
        normalized_name=nk,
        scac_code=scac,
        carrier_type=payload.carrier_type or "UNKNOWN",
        website=payload.website,
        notes=payload.notes,
        is_verified=payload.is_verified,
        is_active=True,
        created_by=user.id,
        updated_by=user.id,
    )
    db.add(c)
    db.flush()
    log_event(db, action="CARRIER_CREATE", entity_type="carriers", entity_id=c.id, actor_user_id=user.id, after_state={"name": c.name, "scac_code": c.scac_code})
    db.commit()
    db.refresh(c)
    return {"id": c.id, "name": c.name, "scac_code": c.scac_code, "is_active": c.is_active, "is_verified": c.is_verified}


@router.patch("/carriers/{carrier_id}")
def update_carrier(
    carrier_id: str,
    payload: CarrierUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    c = db.query(Carrier).filter(Carrier.id == carrier_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Carrier not found")
    before = {"name": c.name, "is_active": c.is_active, "is_verified": c.is_verified, "scac_code": c.scac_code}
    if payload.name is not None:
        nk = normalize_key(payload.name)
        dup = db.query(Carrier).filter(Carrier.normalized_name == nk, Carrier.id != carrier_id).first()
        if dup:
            raise HTTPException(status_code=409, detail="Another carrier already uses that name")
        c.name = payload.name.strip()
        c.normalized_name = nk
    if payload.scac_code is not None:
        sc = payload.scac_code.strip().upper() or None
        if sc and db.query(Carrier).filter(Carrier.scac_code == sc, Carrier.id != carrier_id).first():
            raise HTTPException(status_code=409, detail="SCAC code already exists")
        c.scac_code = sc
    for field in ("carrier_type", "website", "notes", "is_verified", "is_active"):
        val = getattr(payload, field)
        if val is not None:
            setattr(c, field, val)
    c.updated_by = user.id
    log_event(db, action="CARRIER_UPDATE", entity_type="carriers", entity_id=c.id, actor_user_id=user.id, before_state=before, after_state={"name": c.name, "is_active": c.is_active, "is_verified": c.is_verified})
    db.commit()
    return {"id": c.id, "name": c.name, "is_active": c.is_active, "is_verified": c.is_verified}


@router.post("/carriers/{carrier_id}/aliases", status_code=201)
def add_carrier_alias(
    carrier_id: str,
    payload: AliasCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    c = db.query(Carrier).filter(Carrier.id == carrier_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Carrier not found")
    na = normalize_key(payload.alias)
    if db.query(CarrierAlias).filter(CarrierAlias.normalized_alias == na).first():
        raise HTTPException(status_code=409, detail="Alias already exists")
    al = CarrierAlias(carrier_id=carrier_id, alias=payload.alias.strip(), normalized_alias=na, source="MANUAL")
    db.add(al)
    log_event(db, action="CARRIER_ALIAS_ADD", entity_type="carrier_aliases", entity_id=carrier_id, actor_user_id=user.id, after_state={"alias": payload.alias})
    db.commit()
    return {"id": al.id, "alias": al.alias}


# --- Ports (Single Shared Master for POL & POD) ---
@router.get("/ports")
def list_ports(
    q: Optional[str] = Query(default=None),
    country: Optional[str] = Query(default=None),
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:read")),
):
    query = db.query(Port).options(joinedload(Port.aliases))
    if not include_inactive:
        query = query.filter(Port.is_active.is_(True))
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(Port.name.ilike(like), Port.country.ilike(like), Port.unlocode.ilike(like)))
    if country:
        query = query.filter(Port.country.ilike(f"%{country.strip()}%"))
    rows = query.order_by(Port.name.asc(), Port.country.asc()).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "country": p.country,
            "country_iso2": p.country_iso2,
            "region_group": p.region_group,
            "unlocode": p.unlocode,
            "location_type": p.location_type,
            "notes": p.notes,
            "is_verified": p.is_verified,
            "is_active": p.is_active,
            "aliases": [{"id": a.id, "alias": a.alias, "country_hint": a.country_hint} for a in p.aliases],
        }
        for p in rows
    ]


@router.post("/ports", status_code=201)
def create_port(
    payload: PortCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    nk = f"{normalize_key(payload.name)}|{normalize_key(payload.country)}"
    if db.query(Port).filter(Port.normalized_key == nk).first():
        raise HTTPException(status_code=409, detail=f"Duplicate port: '{payload.name}' ({payload.country})")
    ul = payload.unlocode.strip().upper() if payload.unlocode else None
    if ul and db.query(Port).filter(Port.unlocode == ul).first():
        raise HTTPException(status_code=409, detail=f"UN/LOCODE already exists: '{ul}'")
    p = Port(
        name=payload.name.strip(),
        country=payload.country.strip(),
        country_iso2=payload.country_iso2.upper() if payload.country_iso2 else None,
        region_group=payload.region_group,
        unlocode=ul,
        location_type=payload.location_type,
        normalized_key=nk,
        notes=payload.notes,
        is_verified=payload.is_verified,
        is_active=True,
        created_by=user.id,
        updated_by=user.id,
    )
    db.add(p)
    db.flush()
    log_event(db, action="PORT_CREATE", entity_type="ports", entity_id=p.id, actor_user_id=user.id, after_state={"name": p.name, "country": p.country, "unlocode": p.unlocode})
    db.commit()
    db.refresh(p)
    return {"id": p.id, "name": p.name, "country": p.country, "unlocode": p.unlocode, "is_active": p.is_active}


@router.patch("/ports/{port_id}")
def update_port(
    port_id: str,
    payload: PortUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    p = db.query(Port).filter(Port.id == port_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Port not found")
    before = {"name": p.name, "country": p.country, "unlocode": p.unlocode, "is_active": p.is_active}
    new_name = payload.name.strip() if payload.name is not None else p.name
    new_country = payload.country.strip() if payload.country is not None else p.country
    nk = f"{normalize_key(new_name)}|{normalize_key(new_country)}"
    if db.query(Port).filter(Port.normalized_key == nk, Port.id != port_id).first():
        raise HTTPException(status_code=409, detail="Another port already exists with that name and country")
    p.name, p.country, p.normalized_key = new_name, new_country, nk
    if payload.unlocode is not None:
        ul = payload.unlocode.strip().upper() or None
        if ul and db.query(Port).filter(Port.unlocode == ul, Port.id != port_id).first():
            raise HTTPException(status_code=409, detail="UN/LOCODE already exists")
        p.unlocode = ul
    for field in ("country_iso2", "region_group", "location_type", "notes", "is_verified", "is_active"):
        val = getattr(payload, field)
        if val is not None:
            setattr(p, field, val)
    p.updated_by = user.id
    log_event(db, action="PORT_UPDATE", entity_type="ports", entity_id=p.id, actor_user_id=user.id, before_state=before, after_state={"name": p.name, "country": p.country, "is_active": p.is_active})
    db.commit()
    return {"id": p.id, "name": p.name, "country": p.country, "is_active": p.is_active}


@router.post("/ports/{port_id}/aliases", status_code=201)
def add_port_alias(
    port_id: str,
    payload: AliasCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    p = db.query(Port).filter(Port.id == port_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Port not found")
    na = normalize_key(payload.alias)
    ch_norm = normalize_key(payload.country_hint) if payload.country_hint else ""
    if db.query(PortAlias).filter(PortAlias.normalized_alias == na, PortAlias.country_hint_norm == ch_norm).first():
        raise HTTPException(status_code=409, detail="Port alias already exists")
    al = PortAlias(port_id=port_id, alias=payload.alias.strip(), normalized_alias=na, country_hint=payload.country_hint, country_hint_norm=ch_norm)
    db.add(al)
    log_event(db, action="PORT_ALIAS_ADD", entity_type="port_aliases", entity_id=port_id, actor_user_id=user.id, after_state={"alias": payload.alias})
    db.commit()
    return {"id": al.id, "alias": al.alias}


# --- Load Port Agents ---
@router.get("/load-port-agents")
def list_load_port_agents(
    q: Optional[str] = Query(default=None),
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:read")),
):
    query = db.query(LoadPortAgent)
    if not include_inactive:
        query = query.filter(LoadPortAgent.is_active.is_(True))
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(or_(LoadPortAgent.name.ilike(like), LoadPortAgent.country.ilike(like)))
    rows = query.order_by(LoadPortAgent.name.asc()).all()
    return [
        {
            "id": a.id,
            "name": a.name,
            "country": a.country,
            "contact_info": a.contact_info,
            "notes": a.notes,
            "is_active": a.is_active,
        }
        for a in rows
    ]


@router.post("/load-port-agents", status_code=201)
def create_load_port_agent(
    payload: LoadPortAgentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    nk = normalize_key(payload.name)
    if not nk:
        raise HTTPException(status_code=400, detail="Load port agent name is required")
    if db.query(LoadPortAgent).filter(LoadPortAgent.normalized_name == nk).first():
        raise HTTPException(status_code=409, detail=f"Duplicate load port agent: '{payload.name}'")
    a = LoadPortAgent(
        name=payload.name.strip()[:160],
        normalized_name=nk,
        country=payload.country.strip() if payload.country else None,
        contact_info=payload.contact_info.strip() if payload.contact_info else None,
        notes=payload.notes.strip() if payload.notes else None,
        is_active=True,
        created_by=user.id,
        updated_by=user.id,
    )
    db.add(a)
    db.flush()
    log_event(db, action="LOAD_PORT_AGENT_CREATE", entity_type="load_port_agents", entity_id=a.id, actor_user_id=user.id, after_state={"name": a.name, "country": a.country})
    db.commit()
    db.refresh(a)
    return {"id": a.id, "name": a.name, "country": a.country, "contact_info": a.contact_info, "notes": a.notes, "is_active": a.is_active}


@router.patch("/load-port-agents/{agent_id}")
def update_load_port_agent(
    agent_id: str,
    payload: LoadPortAgentUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:write")),
):
    a = db.query(LoadPortAgent).filter(LoadPortAgent.id == agent_id).first()
    if not a:
        raise HTTPException(status_code=404, detail="Load port agent not found")
    before = {"name": a.name, "country": a.country, "contact_info": a.contact_info, "is_active": a.is_active}
    if payload.name is not None:
        nk = normalize_key(payload.name)
        if not nk:
            raise HTTPException(status_code=400, detail="Load port agent name cannot be empty")
        if db.query(LoadPortAgent).filter(LoadPortAgent.normalized_name == nk, LoadPortAgent.id != agent_id).first():
            raise HTTPException(status_code=409, detail="Another load port agent already uses that name")
        a.name = payload.name.strip()[:160]
        a.normalized_name = nk
    for field in ("country", "contact_info", "notes", "is_active"):
        val = getattr(payload, field)
        if val is not None:
            setattr(a, field, val.strip() if isinstance(val, str) else val)
    a.updated_by = user.id
    log_event(db, action="LOAD_PORT_AGENT_UPDATE", entity_type="load_port_agents", entity_id=a.id, actor_user_id=user.id, before_state=before, after_state={"name": a.name, "is_active": a.is_active})
    db.commit()
    return {"id": a.id, "name": a.name, "is_active": a.is_active}


# --- Reference Masters (Equipment, Charges, Commodities, Categories, Currencies) ---
@router.get("/reference")
def get_all_reference_masters(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("master:read")),
):
    return {
        "equipment_types": [
            {"id": e.id, "code": e.code, "display_name": e.display_name, "teu_factor": str(e.teu_factor), "is_active": e.is_active}
            for e in db.query(EquipmentType).order_by(EquipmentType.sort_order).all()
        ],
        "charge_types": [
            {"id": c.id, "code": c.code, "name": c.name, "description": c.description, "is_basic": c.is_basic, "is_lumpsum": c.is_lumpsum, "default_basis": c.default_basis, "is_active": c.is_active}
            for c in db.query(ChargeType).order_by(ChargeType.sort_order).all()
        ],
        "commodities": [
            {"id": cm.id, "code": cm.code, "name": cm.name, "is_restricted": cm.is_restricted, "is_active": cm.is_active}
            for cm in db.query(Commodity).order_by(Commodity.is_restricted.asc(), Commodity.name.asc()).all()
        ],
        "rate_categories": [
            {"id": rc.id, "code": rc.code, "name": rc.name, "is_active": rc.is_active}
            for rc in db.query(RateCategory).order_by(RateCategory.name.asc()).all()
        ],
        "currencies": [
            {"code": cu.code, "name": cu.name, "symbol": cu.symbol, "minor_unit": cu.minor_unit, "is_active": cu.is_active}
            for cu in db.query(Currency).order_by(Currency.code.asc()).all()
        ],
    }


@router.post("/equipment-types", status_code=201)
def create_equipment(payload: SimpleMasterCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("master:write"))):
    code = payload.code.strip().upper()
    if db.query(EquipmentType).filter(EquipmentType.code == code).first():
        raise HTTPException(status_code=409, detail="Equipment code exists")
    e = EquipmentType(code=code, display_name=payload.name.strip(), teu_factor=payload.teu_factor or 1.0, sort_order=99, is_active=True)
    db.add(e)
    log_event(db, action="EQUIPMENT_CREATE", entity_type="equipment_types", entity_id=code, actor_user_id=user.id)
    db.commit()
    return {"id": e.id, "code": e.code, "display_name": e.display_name}


@router.post("/charge-types", status_code=201)
def create_charge_type(payload: SimpleMasterCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("master:write"))):
    code = payload.code.strip().upper()
    if db.query(ChargeType).filter(ChargeType.code == code).first():
        raise HTTPException(status_code=409, detail="Charge type code exists")
    ct = ChargeType(code=code, name=payload.name.strip(), default_basis=payload.default_basis or "UNKNOWN", sort_order=99, is_active=True)
    db.add(ct)
    log_event(db, action="CHARGE_TYPE_CREATE", entity_type="charge_types", entity_id=code, actor_user_id=user.id)
    db.commit()
    return {"id": ct.id, "code": ct.code, "name": ct.name, "default_basis": ct.default_basis}


@router.patch("/charge-types/{charge_type_id}/basis")
def update_charge_basis(charge_type_id: str, basis: str = Query(...), db: Session = Depends(get_db), user: User = Depends(require_permission("master:write"))):
    b = basis.upper()
    if b not in ("PER_CONTAINER", "PER_TEU", "PER_BL", "PER_SHIPMENT", "PER_MT", "FLAT", "UNKNOWN"):
        raise HTTPException(status_code=400, detail="Invalid basis")
    ct = db.query(ChargeType).filter(ChargeType.id == charge_type_id).first()
    if not ct:
        raise HTTPException(status_code=404, detail="Charge type not found")
    old = ct.default_basis
    ct.default_basis = b
    log_event(db, action="CHARGE_BASIS_UPDATE", entity_type="charge_types", entity_id=ct.id, actor_user_id=user.id, before_state={"default_basis": old}, after_state={"default_basis": b})
    db.commit()
    return {"id": ct.id, "code": ct.code, "default_basis": ct.default_basis}


@router.post("/commodities", status_code=201)
def create_commodity(payload: SimpleMasterCreate, db: Session = Depends(get_db), user: User = Depends(require_permission("master:write"))):
    code = payload.code.strip().upper()
    if db.query(Commodity).filter(Commodity.code == code).first():
        raise HTTPException(status_code=409, detail="Commodity code exists")
    cm = Commodity(code=code, name=payload.name.strip(), is_restricted=bool(payload.is_restricted), is_active=True)
    db.add(cm)
    log_event(db, action="COMMODITY_CREATE", entity_type="commodities", entity_id=code, actor_user_id=user.id)
    db.commit()
    return {"id": cm.id, "code": cm.code, "name": cm.name, "is_restricted": cm.is_restricted}
