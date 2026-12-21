import io
import os
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from xml.sax.saxutils import escape as xml_escape

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch, mm
from reportlab.platypus import Image as RLImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.core.config import get_settings
from app.core.security import sanitize_excel_text

CHARGE_ORDER = ["BASIC", "BAF", "CAF", "WRS", "PSS", "GRI", "LSS", "EBS", "LUMPSUM"]


def _format_free_time(item: Dict[str, Any]) -> str:
    parts = []
    if item.get("free_time_combined_days") is not None:
        parts.append(f"{item['free_time_combined_days']}d combined")
    if item.get("free_time_demurrage_days") is not None:
        parts.append(f"{item['free_time_demurrage_days']}d DEM")
    if item.get("free_time_detention_days") is not None:
        parts.append(f"{item['free_time_detention_days']}d DET")
    if item.get("free_time_notes"):
        parts.append(str(item["free_time_notes"]))
    return " / ".join(parts) if parts else "-"


def _charge_val(item: Dict[str, Any], code: str, converted: bool = False) -> Optional[str]:
    for ch in item.get("charges", []):
        if ch["charge_code"] == code:
            return ch["converted_amount"] if converted else ch["effective_amount"]
    return None


def build_comparison_excel(
    *,
    items: List[Dict[str, Any]],
    pol_label: str,
    pod_label: str,
    equipment_label: str,
    comparison_date: str,
    target_currency: Optional[str],
    include_audit_meta: bool,
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Carrier Comparison"

    navy = "132958"
    orange = "FF6600"
    thin = Side(border_style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    headers = [
        "Carrier", "POL", "POD", "Equipment", "Category", "Commodity", "Orig CCY",
        "Basic Freight", "BAF", "CAF", "WRS", "PSS", "GRI", "LSS", "EBS", "Lumpsum",
        "Orig Total", "Total Status",
    ]
    if target_currency:
        headers.extend([f"Converted Total ({target_currency})", "FX Rate Used", "FX Rate Date"])
    headers.extend(["Free Time", "Container Weight", "Load Port Agent", "Valid From", "Valid To", "Entry Date", "Validity", "Remarks"])
    if include_audit_meta:
        headers.extend(["Submitted By", "Revision Reason"])

    last_col = get_column_letter(len(headers))
    ws.merge_cells(f"A1:{last_col}1")
    t = ws["A1"]
    t.value = "NAVER LINE (NLG) - INTERNAL FREIGHT RATE COMPARISON REPORT"
    t.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    t.fill = PatternFill(start_color=navy, end_color=navy, fill_type="solid")
    t.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 28

    ws.merge_cells(f"A2:{last_col}2")
    sub = ws["A2"]
    sub.value = (
        f"POL: {pol_label}   |   POD: {pod_label}   |   Equipment: {equipment_label}   |   "
        f"Comparison Date: {comparison_date}   |   Comparison Currency: {target_currency or 'Original'}   |   INTERNAL REFERENCE ONLY"
    )
    sub.font = Font(size=9, bold=True, color="1E293B")
    sub.fill = PatternFill(start_color="FDE68A", end_color="FDE68A", fill_type="solid")
    sub.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 20

    hdr_row = 4
    hdr_fill = PatternFill(start_color=navy, end_color=navy, fill_type="solid")
    for idx, h in enumerate(headers, start=1):
        c = ws.cell(row=hdr_row, column=idx, value=h)
        c.font = Font(bold=True, color="FFFFFF", size=9)
        c.fill = hdr_fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        c.border = border
    ws.row_dimensions[hdr_row].height = 28

    stale_any = False
    for r_offset, item in enumerate(items, start=1):
        r = hdr_row + r_offset
        if item.get("has_stale_fx"):
            stale_any = True
        row_vals: List[Any] = [
            sanitize_excel_text(item["carrier"]["name"]),
            sanitize_excel_text(f"{item['pol']['name']} ({item['pol']['country']})"),
            sanitize_excel_text(f"{item['pod']['name']} ({item['pod']['country']})"),
            item["equipment_type"]["display_name"],
            item["rate_category"]["name"],
            item["commodity"]["name"] + (" [RESTRICTED]" if item["commodity"]["is_restricted"] else ""),
            item["primary_currency_code"],
        ]
        for code in CHARGE_ORDER:
            v = _charge_val(item, code, converted=False)
            row_vals.append(float(Decimal(v)) if v is not None else "N/Q")
        ot = item.get("original_total_sum")
        row_vals.append(float(Decimal(ot)) if ot is not None else "N/A")
        row_vals.append(item.get("total_status", ""))

        if target_currency:
            ct = item.get("converted_total_sum")
            row_vals.append(float(Decimal(ct)) if ct is not None else "N/A")
            fx_list = item.get("fx_applied") or []
            if fx_list:
                row_vals.append("; ".join(f"{f['base']}/{f['target']}={f['rate']}" for f in fx_list))
                row_vals.append("; ".join(f"{f['rate_date']}{' [STALE]' if f.get('is_stale') else ''}" for f in fx_list))
            else:
                row_vals.append("1.000000" if item["primary_currency_code"] == target_currency else "MISSING")
                row_vals.append(comparison_date)

        wt = f"{item['container_weight_value']} {item['container_weight_unit'] or ''}".strip() if item.get("container_weight_value") else "-"
        row_vals.extend([
            sanitize_excel_text(_format_free_time(item)),
            wt,
            sanitize_excel_text(item.get("load_port_agent_name") or ""),
            item["effective_date"],
            item["expiry_date"],
            item["entry_date"],
            item["validity_flag"],
            sanitize_excel_text(item.get("remarks") or ""),
        ])
        if include_audit_meta:
            sub_by = (item.get("submitted_by") or {}).get("full_name") or ""
            row_vals.extend([sanitize_excel_text(sub_by), sanitize_excel_text(item.get("revision_reason") or "")])

        for c_i, val in enumerate(row_vals, start=1):
            cell = ws.cell(row=r, column=c_i, value=val)
            cell.border = border
            cell.font = Font(size=9)
            if isinstance(val, (int, float)):
                cell.number_format = "#,##0.00"
                cell.alignment = Alignment(horizontal="right", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
            if r_offset % 2 == 0:
                cell.fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")

    foot_r = hdr_row + len(items) + 2
    ws.cell(row=foot_r, column=1, value=f"Generated (UTC): {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')} | N/Q = Not Quoted (distinct from 0.00)").font = Font(size=8, italic=True, color="475569")
    if stale_any:
        warn = ws.cell(row=foot_r + 1, column=1, value="WARNING: One or more exchange rates used in this report are STALE. Verify before relying on converted totals.")
        warn.font = Font(size=9, bold=True, color="B91C1C")

    ws.freeze_panes = "B5"
    for idx in range(1, len(headers) + 1):
        ws.column_dimensions[get_column_letter(idx)].width = 16 if idx <= 6 else 13

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def build_comparison_pdf(
    *,
    items: List[Dict[str, Any]],
    pol_label: str,
    pod_label: str,
    equipment_label: str,
    comparison_date: str,
    target_currency: Optional[str],
    include_audit_meta: bool,
) -> bytes:
    settings = get_settings()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title="NLG Internal Freight Rate Comparison Report",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("NLGTitle", parent=styles["Heading1"], fontSize=14, textColor=colors.HexColor("#132958"), spaceAfter=2)
    meta_style = ParagraphStyle("NLGMeta", parent=styles["Normal"], fontSize=8, textColor=colors.HexColor("#334155"), spaceAfter=4)
    cell_style = ParagraphStyle("NLGCell", parent=styles["Normal"], fontSize=6.8, leading=8.2)
    warn_style = ParagraphStyle("NLGWarn", parent=styles["Normal"], fontSize=7.5, textColor=colors.HexColor("#B91C1C"), spaceBefore=4)

    story = []

    # Header with authentic Naver Line JPEG kept at <= 1.15 in wide (sharp at 300 DPI)
    header_cells = []
    logo_path = settings.BRAND_LOGO_LIGHT_PATH
    if logo_path and os.path.exists(logo_path):
        logo = RLImage(logo_path, width=1.15 * inch, height=1.15 * inch * (89 / 348))
        header_cells.append(logo)
    else:
        header_cells.append(Paragraph("<b>NAVER LINE</b>", title_style))

    header_text = Paragraph(
        f"<b>{xml_escape(settings.BRAND_LEGAL_NAME)} - Internal Freight Rate Comparison</b><br/>"
        f"<font size='7.5' color='#475569'>Strictly Internal Reference Document (Not a Customer Quotation)</font>",
        ParagraphStyle("HdrTxt", parent=styles["Normal"], fontSize=11, textColor=colors.HexColor("#132958"), leading=13),
    )
    header_cells.append(header_text)
    hdr_tbl = Table([header_cells], colWidths=[1.35 * inch, 9.2 * inch])
    hdr_tbl.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LINEBELOW", (0, 0), (-1, 0), 2, colors.HexColor("#FF6600")),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
    ]))
    story.append(hdr_tbl)
    story.append(Spacer(1, 6))

    story.append(Paragraph(
        f"<b>POL:</b> {xml_escape(pol_label)} &nbsp;&nbsp;|&nbsp;&nbsp; <b>POD:</b> {xml_escape(pod_label)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Equipment:</b> {xml_escape(equipment_label)} &nbsp;&nbsp;|&nbsp;&nbsp; <b>Comparison Date:</b> {xml_escape(comparison_date)} &nbsp;&nbsp;|&nbsp;&nbsp; "
        f"<b>Display Currency:</b> {xml_escape(target_currency or 'Original')}",
        meta_style,
    ))

    if not items:
        story.append(Spacer(1, 16))
        story.append(Paragraph("No matching freight rates found for the selected criteria.", styles["Normal"]))
    else:
        # Side-by-side layout: Charges as rows, carriers as columns (chunked 6 carriers per table for readability)
        chunk_size = 6
        stale_detected = False
        for start in range(0, len(items), chunk_size):
            chunk = items[start : start + chunk_size]
            tbl_data = []
            top_row = [Paragraph("<b>Field / Charge</b>", cell_style)]
            for it in chunk:
                comm_tag = f"<br/><font color='#B45309'>[{xml_escape(it['commodity']['name'])}]</font>" if it["commodity"]["is_restricted"] else ""
                top_row.append(Paragraph(f"<b>{xml_escape(it['carrier']['name'])}</b><br/><font size='6'>{xml_escape(it['rate_category']['name'])}{comm_tag}</font>", cell_style))
            tbl_data.append(top_row)

            def _add_row(label: str, values: List[str]):
                tbl_data.append([Paragraph(f"<b>{xml_escape(label)}</b>", cell_style)] + [Paragraph(v, cell_style) for v in values])

            _add_row("Original Currency", [xml_escape(it["primary_currency_code"]) for it in chunk])
            _add_row("Equipment", [xml_escape(it["equipment_type"]["display_name"]) for it in chunk])
            for code in CHARGE_ORDER:
                vals = []
                for it in chunk:
                    orig = _charge_val(it, code, converted=False)
                    if orig is None:
                        vals.append("<font color='#94A3B8'>N/Q</font>")
                    elif target_currency and it["primary_currency_code"] != target_currency:
                        conv = _charge_val(it, code, converted=True)
                        vals.append(f"{it['primary_currency_code']} {orig}<br/><font color='#1D4ED8'>({target_currency} {conv or 'N/A'})</font>")
                    else:
                        vals.append(f"{it['primary_currency_code']} {orig}")
                _add_row(code if code != "BASIC" else "Basic Freight", vals)

            # Totals row
            tot_vals = []
            for it in chunk:
                if it.get("has_stale_fx"):
                    stale_detected = True
                ot = it.get("original_total_sum")
                ts = it.get("total_status", "")
                line = f"<b>{it['primary_currency_code']} {ot}</b>" if ot is not None else "<b>N/A</b>"
                if target_currency and it["primary_currency_code"] != target_currency:
                    ct = it.get("converted_total_sum")
                    line += f"<br/><font color='#1D4ED8'><b>{target_currency} {ct or 'N/A'}</b></font>"
                line += f"<br/><font size='5.8' color='#64748B'>{ts}</font>"
                tot_vals.append(line)
            _add_row("Total (Sum)", tot_vals)

            _add_row("Validity Period", [f"{xml_escape(it['effective_date'])} to {xml_escape(it['expiry_date'])}<br/><font size='5.8'>{xml_escape(it['validity_flag'])}</font>" for it in chunk])
            _add_row("Free Time", [xml_escape(_format_free_time(it)) for it in chunk])
            _add_row("Load Port Agent", [xml_escape(it.get("load_port_agent_name") or "-") for it in chunk])
            _add_row("Remarks", [xml_escape((it.get("remarks") or "-")[:90]) for it in chunk])
            _add_row("Entry Date", [xml_escape(it["entry_date"]) for it in chunk])

            col_w = [1.45 * inch] + [((10.55 - 1.45) / len(chunk)) * inch] * len(chunk)
            t = Table(tbl_data, colWidths=col_w, repeatRows=1)
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E2E8F0")),
                ("BACKGROUND", (0, 12), (-1, 12), colors.HexColor("#F1F5F9")),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(t)
            story.append(Spacer(1, 8))

        # FX footnote table
        fx_seen = []
        seen_keys = set()
        for it in items:
            for f in it.get("fx_applied") or []:
                k = (f["base"], f["target"], f["rate"], f["rate_date"], f["source"])
                if k not in seen_keys:
                    seen_keys.add(k)
                    fx_seen.append(f)
        if fx_seen:
            fx_note = "FX Reference Snapshots Applied: " + " | ".join(
                xml_escape(
                    f"{f['base']}->{f['target']} = {f['rate']} (date: {f['rate_date']}, source: {f['source']}"
                    f"{', STALE' if f.get('is_stale') else ''})"
                )
                for f in fx_seen
            )
            story.append(Paragraph(fx_note, meta_style))
        if stale_detected:
            story.append(Paragraph("WARNING: One or more converted values rely on STALE exchange-rate snapshots.", warn_style))

    def _footer(canvas, doc_obj):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.HexColor("#64748B"))
        ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        canvas.drawString(12 * mm, 8 * mm, f"{settings.BRAND_LEGAL_NAME} | INTERNAL USE ONLY | N/Q = Not Quoted (distinct from 0.00) | Generated: {ts}")
        canvas.drawRightString(landscape(A4)[0] - 12 * mm, 8 * mm, f"Page {doc_obj.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)
    return buf.getvalue()
