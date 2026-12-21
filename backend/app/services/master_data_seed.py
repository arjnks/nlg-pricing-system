import re
from decimal import Decimal
from typing import Optional
from sqlalchemy.orm import Session

from app.core.permissions import PERMISSION_CATALOG, ROLE_DEFAULT_PERMISSIONS
from app.core.security import hash_password
from app.models import (
    Carrier,
    CarrierAlias,
    ChargeType,
    Commodity,
    Currency,
    EquipmentType,
    ImportProfile,
    Permission,
    Port,
    PortAlias,
    RateCategory,
    Role,
    RolePermission,
    SystemSetting,
    User,
    UserPermission,
    UserRole,
)
from app.services.settings_service import DEFAULT_SETTINGS


def normalize_key(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", text.lower())).strip()


# Exact 38 raw carriers supplied in brief Section 5.1 (preserved verbatim pending reconciliation)
INITIAL_CARRIERS = [
    ("Maersk", None, "MAINLINE", None),
    ("CMA-CGM", "CMDU", "MAINLINE", None),
    ("Hapag Lloyd", "HLCU", "MAINLINE", None),
    ("MSC", "MSCU", "MAINLINE", None),
    ("Cosco", "COSU", "MAINLINE", None),
    ("Ocean Network Express (ONE)", "ONEY", "MAINLINE", None),
    ("Ever Green", "EGLV", "MAINLINE", "Verify spacing vs 'Evergreen'"),
    ("Wan Hai", "WHLC", "MAINLINE", None),
    ("HMM Co LTD", "HDMU", "MAINLINE", None),
    ("Yang Ming Marine", "YMLU", "MAINLINE", None),
    ("Star Shipping", None, "UNKNOWN", None),
    ("Pacific Internation Line (PIL)", "PCIU", "MAINLINE", "Typo in source: 'Internation' -> 'International'"),
    ("Emirates Shipping Line", "ESPU", "MAINLINE", None),
    ("Xpress Feeder", "XPFU", "FEEDER", None),
    ("UniFeeder", "UFEE", "FEEDER", None),
    ("Korea Marine Transport Corporation (KMTC)", "KMTC", "MAINLINE", None),
    ("Global Feeder Shipping", None, "FEEDER", "Potential duplicate of entry #27 'GFS' - confirm before merge"),
    ("Regional Container Line (RCL)", "REGU", "FEEDER", None),
    ("OOCL", "OOLU", "MAINLINE", None),
    ("Mesina", None, "UNKNOWN", "Verify spelling vs 'Messina' (Ignazio Messina & C.)"),
    ("TS Line", "TSLI", "MAINLINE", None),
    ("Sino trans", None, "MAINLINE", "Potential duplicate of entry #38 'Sinotrans' - confirm before merge"),
    ("SM Liine", "SMLM", "MAINLINE", "Typo in source: 'Liine' -> 'Line'"),
    ("Bahri", "BHRI", "MAINLINE", None),
    ("BMC", None, "UNKNOWN", None),
    ("WEC Line", "WECU", "FEEDER", None),
    ("GFS", None, "FEEDER", "Potential duplicate of entry #17 'Global Feeder Shipping' - confirm before merge"),
    ("Hamburg SUD", "SUDU", "MAINLINE", "Historically acquired by Maersk; verify if tracked independently"),
    ("Pan Asia", None, "NVOCC", None),
    ("Trans Asia", None, "NVOCC", None),
    ("Good Rich", None, "UNKNOWN", "Verify spacing vs 'Goodrich'"),
    ("Vasco", None, "UNKNOWN", None),
    ("Navis", None, "UNKNOWN", None),
    ("Perma", None, "UNKNOWN", None),
    ("Samudra", None, "FEEDER", None),
    ("Sarjak", None, "NVOCC", None),
    ("Sinokor", "SNKO", "MAINLINE", None),
    ("Sinotrans", "SINO", "MAINLINE", "Potential duplicate of entry #22 'Sino trans' - confirm before merge"),
]

# Exact 80 raw ports supplied in brief Section 5.2 (A=35, B=21, C=15, D=9)
INITIAL_PORTS = [
    # A. Asia, Middle East and Africa (35)
    ("Shanghai", "China", "CN", "Asia, Middle East & Africa", "CNSHA", "SEAPORT", None),
    ("Singapore", "Singapore", "SG", "Asia, Middle East & Africa", "SGSIN", "SEAPORT", "Duplicate variant with 'Port of Singapore' - confirm merge"),
    ("Ningbo-Zhoushan", "China", "CN", "Asia, Middle East & Africa", "CNNGB", "SEAPORT", None),
    ("Shenzhen", "China", "CN", "Asia, Middle East & Africa", "CNSZX", "SEAPORT", None),
    ("Qingdao", "China", "CN", "Asia, Middle East & Africa", "CNTAO", "SEAPORT", None),
    ("Guangzhou Harbor", "China", "CN", "Asia, Middle East & Africa", None, "SEAPORT", "Duplicate variant with 'Guangzhou' - confirm merge (CNCAN)"),
    ("Busan", "South Korea", "KR", "Asia, Middle East & Africa", "KRPUS", "SEAPORT", None),
    ("Tianjin", "China", "CN", "Asia, Middle East & Africa", "CNTSN", "SEAPORT", None),
    ("Jebel Ali, Dubai", "UAE", "AE", "Asia, Middle East & Africa", "AEJEA", "SEAPORT", None),
    ("Khor Fa Khan", "UAE", "AE", "Asia, Middle East & Africa", "AEKLF", "SEAPORT", "Spelling verification: 'Khor Fakkan'"),
    ("Fujairah Port", "UAE", "AE", "Asia, Middle East & Africa", "AEFJR", "SEAPORT", None),
    ("Abhu Dhabi Port", "UAE", "AE", "Asia, Middle East & Africa", "AEAUH", "SEAPORT", "Typo in source: 'Abhu Dhabi' -> 'Abu Dhabi' (clarify Khalifa vs Zayed)"),
    ("Sharjah Port", "UAE", "AE", "Asia, Middle East & Africa", "AESHJ", "SEAPORT", None),
    ("Ras Al Khaimah Port", "UAE", "AE", "Asia, Middle East & Africa", "AERKT", "SEAPORT", None),
    ("Umm Al Quwain Port", "UAE", "AE", "Asia, Middle East & Africa", "AEQIW", "SEAPORT", None),
    ("Port Klang", "Malaysia", "MY", "Asia, Middle East & Africa", "MYPKG", "SEAPORT", None),
    ("Port of Durban", "South Africa", "ZA", "Asia, Middle East & Africa", "ZADUR", "SEAPORT", None),
    ("Port of Mombasa", "Kenya", "KE", "Asia, Middle East & Africa", "KEMBA", "SEAPORT", None),
    ("Port of Djibouti", "Djibouti", "DJ", "Asia, Middle East & Africa", "DJJIB", "SEAPORT", None),
    ("Port of Lagos / Apapa", "Nigeria", "NG", "Asia, Middle East & Africa", "NGAPP", "COMBINED_COMPLEX", "Clarify combined Lagos/Apapa vs separate Tin Can Island (NGTIN)"),
    ("Port of Tangier Med", "Morocco", "MA", "Asia, Middle East & Africa", "MAPTM", "SEAPORT", None),
    ("Guangzhou", "China", "CN", "Asia, Middle East & Africa", "CNCAN", "SEAPORT", "Duplicate variant with 'Guangzhou Harbor' - confirm merge"),
    ("Hong Kong", "China", "HK", "Asia, Middle East & Africa", "HKHKG", "SEAPORT", None),
    ("Yokohama", "Japan", "JP", "Asia, Middle East & Africa", "JPYOK", "SEAPORT", None),
    ("Nagoya", "Japan", "JP", "Asia, Middle East & Africa", "JPNGO", "SEAPORT", None),
    ("Kobe", "Japan", "JP", "Asia, Middle East & Africa", "JPUKB", "SEAPORT", None),
    ("Tokyo", "Japan", "JP", "Asia, Middle East & Africa", "JPTYO", "SEAPORT", None),
    ("Osaka", "Japan", "JP", "Asia, Middle East & Africa", "JPOSA", "SEAPORT", None),
    ("Port of Singapore", "Singapore", "SG", "Asia, Middle East & Africa", None, "SEAPORT", "Duplicate variant with 'Singapore' (SGSIN) - confirm merge"),
    ("Bintulu", "Malaysia", "MY", "Asia, Middle East & Africa", "MYBTU", "SEAPORT", None),
    ("Labuan", "Malaysia", "MY", "Asia, Middle East & Africa", "MYLBU", "SEAPORT", None),
    ("Pasir Gudang", "Malaysia", "MY", "Asia, Middle East & Africa", "MYPGU", "SEAPORT", None),
    ("Penang", "Malaysia", "MY", "Asia, Middle East & Africa", "MYPEN", "SEAPORT", None),
    ("Tanjung Priok", "Indonesia", "ID", "Asia, Middle East & Africa", "IDTPP", "SEAPORT", "Main Jakarta port (alias: Jakarta / IDJKT)"),
    ("Colombo", "Sri Lanka", "LK", "Asia, Middle East & Africa", "LKCMB", "SEAPORT", None),
    # B. Europe (21)
    ("Rotterdam", "Netherlands", "NL", "Europe", "NLRTM", "SEAPORT", None),
    ("Antwerp-Bruges", "Belgium", "BE", "Europe", "BEANR", "SEAPORT", "Confirm separation vs 'Zee Brugge'"),
    ("Brussels", "Belgium", "BE", "Europe", "BEBRU", "INLAND_ICD", "Inland canal port/ICD - confirm inclusion"),
    ("Zee Brugge", "Belgium", "BE", "Europe", "BEZEE", "SEAPORT", "Confirm separation vs 'Antwerp-Bruges'"),
    ("Hamburg", "Germany", "DE", "Europe", "DEHAM", "SEAPORT", None),
    ("Bremerhaven", "Germany", "DE", "Europe", "DEBRV", "SEAPORT", None),
    ("Valencia", "Spain", "ES", "Europe", "ESVLC", "SEAPORT", None),
    ("Algeciras", "Spain", "ES", "Europe", "ESALG", "SEAPORT", None),
    ("Barcelona", "Spain", "ES", "Europe", "ESBCN", "SEAPORT", None),
    ("Bilbao", "Spain", "ES", "Europe", "ESBIO", "SEAPORT", None),
    ("Alicante", "Spain", "ES", "Europe", "ESALC", "SEAPORT", None),
    ("Piraeus", "Greece", "GR", "Europe", "GRPIR", "SEAPORT", None),
    ("Thessaloniki", "Greece", "GR", "Europe", "GRSKG", "SEAPORT", None),
    ("Felixstowe", "UK", "GB", "Europe", "GBFXT", "SEAPORT", None),
    ("Thames Port", "UK", "GB", "Europe", "GBTHP", "SEAPORT", "Confirm London Thamesport vs London Gateway/Tilbury"),
    ("Southampton", "UK", "GB", "Europe", "GBSOU", "SEAPORT", None),
    ("London", "UK", "GB", "Europe", "GBLON", "COMBINED_COMPLEX", "Clarify terminal: London Gateway (GBLGP) vs Tilbury (GBTIL)"),
    ("Liverpool", "UK", "GB", "Europe", "GBLIV", "SEAPORT", None),
    ("Aberdeen", "UK", "GB", "Europe", "GBABD", "SEAPORT", None),
    ("Belfast", "UK", "GB", "Europe", "GBBEL", "SEAPORT", None),
    ("Birmingham", "UK", "GB", "Europe", "GBBHX", "INLAND_ICD", "Inland city/ICD - confirm inclusion"),
    # C. North America (15)
    ("Los Angeles", "USA", "US", "North America", "USLAX", "SEAPORT", None),
    ("Long Beach", "USA", "US", "North America", "USLGB", "SEAPORT", None),
    ("New York/New Jersey", "USA", "US", "North America", "USNYC", "COMBINED_COMPLEX", "Combined port complex (USNYC/USEWR)"),
    ("Savannah", "USA", "US", "North America", "USSAV", "SEAPORT", None),
    ("Houston", "USA", "US", "North America", "USHOU", "SEAPORT", None),
    ("Seattle", "USA", "US", "North America", "USSEA", "SEAPORT", None),
    ("Oakland", "USA", "US", "North America", "USOAK", "SEAPORT", None),
    ("Miami", "USA", "US", "North America", "USMIA", "SEAPORT", None),
    ("Norfolk", "USA", "US", "North America", "USORF", "SEAPORT", None),
    ("Jacksonville", "USA", "US", "North America", "USJAX", "SEAPORT", None),
    ("Charleston", "USA", "US", "North America", "USCHS", "SEAPORT", None),
    ("New Orleans", "USA", "US", "North America", "USMSY", "SEAPORT", None),
    ("Vancouver", "Canada", "CA", "North America", "CAVAN", "SEAPORT", None),
    ("Montreal", "Canada", "CA", "North America", "CAMTR", "SEAPORT", None),
    ("Halifax", "Canada", "CA", "North America", "CAHAL", "SEAPORT", None),
    # D. South America and Other Regions (9)
    ("Santos", "Brazil", "BR", "South America & Other", "BRSSZ", "SEAPORT", None),
    ("Suva", "Fiji", "FJ", "South America & Other", "FJSUV", "SEAPORT", None),
    ("Moresby", "Papua New Guinea", "PG", "South America & Other", "PGPOM", "SEAPORT", "Official name: Port Moresby"),
    ("Buenos Aires", "Argentina", "AR", "South America & Other", "ARBUE", "SEAPORT", None),
    ("Callao", "Peru", "PE", "South America & Other", "PECLL", "SEAPORT", None),
    ("Cartagena", "Colombia", "CO", "South America & Other", "COCTG", "SEAPORT", None),
    ("Melbourne", "Australia", "AU", "South America & Other", "AUMEL", "SEAPORT", None),
    ("Sydney", "Australia", "AU", "South America & Other", "AUSYD", "SEAPORT", None),
    ("Auckland", "New Zealand", "NZ", "South America & Other", "NZAKL", "SEAPORT", None),
]

INITIAL_EQUIPMENT = [
    ("20GP", "20'", Decimal("1.00"), 1),
    ("40GP", "40'", Decimal("2.00"), 2),
    ("40HC", "40' HC", Decimal("2.00"), 3),
    ("45HC", "45'", Decimal("2.25"), 4),
    ("20OT", "20' OT", Decimal("1.00"), 5),
    ("40OT", "40' OT", Decimal("2.00"), 6),
    ("20RF", "20' RFR", Decimal("1.00"), 7),
    ("40RF", "40' RFR", Decimal("2.00"), 8),
]

INITIAL_CHARGES = [
    ("BASIC", "Basic Freight", "Base ocean freight", True, False, 1),
    ("BAF", "BAF", "Bunker Adjustment Factor", False, False, 2),
    ("CAF", "CAF", "Currency Adjustment Factor", False, False, 3),
    ("WRS", "WRS", "War Risk Surcharge", False, False, 4),
    ("PSS", "PSS", "Peak Season Surcharge", False, False, 5),
    ("GRI", "GRI", "General Rate Increase", False, False, 6),
    ("LSS", "LSS", "Low Sulphur Surcharge", False, False, 7),
    ("EBS", "EBS", "Emergency Bunker Surcharge", False, False, 8),
    ("LUMPSUM", "Lumpsum", "Lump-sum charge", False, True, 9),
]

INITIAL_COMMODITIES = [
    ("GENERAL", "General Cargo", False),
    ("LUBRICANTS", "Lubricants", True),
    ("FOOD_STUFF", "Food Stuff", True),
    ("VEHICLES", "Vehicles", True),
]

INITIAL_CATEGORIES = [
    ("SPOT", "Spot Rate"),
    ("CONTRACT", "Contract Rate"),
    ("NVOCC", "NVOCC Rate"),
    ("SHIPPING_LINE", "Shipping Line Rate"),
]

INITIAL_CURRENCIES = [
    ("USD", "US Dollar", "$", 2),
    ("AED", "UAE Dirham", "AED", 2),
    ("EUR", "Euro", "EUR", 2),
    ("INR", "Indian Rupee", "INR", 2),
]

STANDARD_IMPORT_COLUMNS = {
    "carrier": ["carrier", "shipping line", "line", "carrier name"],
    "pol": ["pol", "port of loading", "origin", "origin port", "loading port"],
    "pol_country": ["pol country", "origin country", "loading country"],
    "pod": ["pod", "port of destination", "destination", "destination port", "discharge port"],
    "pod_country": ["pod country", "destination country", "discharge country"],
    "equipment": ["equipment", "equipment type", "container", "container type", "size"],
    "rate_category": ["rate category", "category", "rate type"],
    "currency": ["currency", "ccy", "curr"],
    "commodity": ["commodity", "cargo", "special freight"],
    "effective_date": ["effective date", "valid from", "validity from", "eff date", "start date"],
    "expiry_date": ["expiry date", "valid to", "valid until", "validity to", "exp date", "end date"],
    "pricing_mode": ["pricing mode", "rate mode"],
    "free_time_combined_days": ["free time", "free days", "free time days"],
    "free_time_demurrage_days": ["demurrage days", "demurrage"],
    "free_time_detention_days": ["detention days", "detention"],
    "container_weight_value": ["container weight", "weight", "max weight", "payload"],
    "container_weight_unit": ["weight unit", "unit"],
    "load_port_agent_name": ["load port agent", "load port agent name", "pol agent", "origin agent", "agent name"],
    "remarks": ["remarks", "notes", "comments"],
    "charge:BASIC": ["basic freight", "ocean freight", "of", "base freight", "basic"],
    "charge:BAF": ["baf"],
    "charge:CAF": ["caf"],
    "charge:WRS": ["wrs"],
    "charge:PSS": ["pss"],
    "charge:GRI": ["gri"],
    "charge:LSS": ["lss"],
    "charge:EBS": ["ebs"],
    "charge:LUMPSUM": ["lumpsum", "lump sum", "all in"],
}


def seed_all(db: Session, *, create_admin_from_env: bool = False, admin_email: Optional[str] = None, admin_password: Optional[str] = None, admin_name: str = "System Administrator") -> dict:
    summary = {}

    # 1. Permissions & Roles
    perm_by_code = {}
    for code, module, desc in PERMISSION_CATALOG:
        p = db.query(Permission).filter(Permission.code == code).first()
        if not p:
            p = Permission(code=code, module=module, description=desc)
            db.add(p)
            db.flush()
        perm_by_code[code] = p

    role_meta = {
        "ADMIN": ("Administrator", "Full administrative, master-data, FX override, user, and audit access"),
        "PRICING": ("Pricing Department", "Rate entry, revision, history, and reporting (bulk import requires explicit per-user grant)"),
        "GENERAL": ("General Employee", "Strictly read-only rate lookup, history, comparison, and report export"),
    }
    role_by_code = {}
    for rcode, (rname, rdesc) in role_meta.items():
        r = db.query(Role).filter(Role.code == rcode).first()
        if not r:
            r = Role(code=rcode, name=rname, description=rdesc, is_system=True, is_active=True)
            db.add(r)
            db.flush()
        role_by_code[rcode] = r

        existing_rp = {rp.permission_id for rp in db.query(RolePermission).filter(RolePermission.role_id == r.id).all()}
        for pcode in ROLE_DEFAULT_PERMISSIONS[rcode]:
            p = perm_by_code[pcode]
            if p.id not in existing_rp:
                db.add(RolePermission(role_id=r.id, permission_id=p.id))

    # 2. System settings
    for key, val, vtype, desc in DEFAULT_SETTINGS:
        if not db.query(SystemSetting).filter(SystemSetting.key == key).first():
            db.add(SystemSetting(key=key, value=val, value_type=vtype, description=desc))

    # 3. Currencies
    for code, name, symbol, minor in INITIAL_CURRENCIES:
        if not db.query(Currency).filter(Currency.code == code).first():
            db.add(Currency(code=code, name=name, symbol=symbol, minor_unit=minor, is_active=True))

    # 4. Equipment Types
    for code, display, teu, sort_order in INITIAL_EQUIPMENT:
        if not db.query(EquipmentType).filter(EquipmentType.code == code).first():
            db.add(EquipmentType(code=code, display_name=display, teu_factor=teu, sort_order=sort_order, is_active=True))

    # 5. Charge Types
    for code, name, desc, is_basic, is_lump, sort_order in INITIAL_CHARGES:
        if not db.query(ChargeType).filter(ChargeType.code == code).first():
            db.add(
                ChargeType(
                    code=code,
                    name=name,
                    description=desc,
                    is_basic=is_basic,
                    is_lumpsum=is_lump,
                    default_basis="UNKNOWN",  # OR-01 pending confirmation
                    sort_order=sort_order,
                    is_active=True,
                )
            )

    # 6. Commodities
    for code, name, restricted in INITIAL_COMMODITIES:
        if not db.query(Commodity).filter(Commodity.code == code).first():
            db.add(Commodity(code=code, name=name, is_restricted=restricted, is_active=True))

    # 7. Rate Categories
    for code, name in INITIAL_CATEGORIES:
        if not db.query(RateCategory).filter(RateCategory.code == code).first():
            db.add(RateCategory(code=code, name=name, is_active=True))

    # 8. Carriers (38 raw entries preserved verbatim)
    carriers_added = 0
    for name, scac, ctype, notes in INITIAL_CARRIERS:
        nkey = normalize_key(name)
        existing = db.query(Carrier).filter(Carrier.normalized_name == nkey).first()
        if not existing:
            scac_to_use = scac
            if scac_to_use and db.query(Carrier).filter(Carrier.scac_code == scac_to_use).first():
                scac_to_use = None
            c = Carrier(
                name=name,
                normalized_name=nkey,
                scac_code=scac_to_use,
                carrier_type=ctype,
                notes=notes,
                is_verified=False,
                is_active=True,
            )
            db.add(c)
            db.flush()
            carriers_added += 1
            if scac_to_use:
                sa = normalize_key(scac_to_use)
                if not db.query(CarrierAlias).filter(CarrierAlias.normalized_alias == sa).first():
                    db.add(CarrierAlias(carrier_id=c.id, alias=scac_to_use, normalized_alias=sa, source="RECONCILIATION"))
    # Helpful non-destructive alias for Jakarta -> Tanjung Priok added below

    # 9. Ports (80 raw entries preserved verbatim)
    ports_added = 0
    for name, country, iso2, region, unlocode, loc_type, notes in INITIAL_PORTS:
        nkey = f"{normalize_key(name)}|{normalize_key(country)}"
        existing = db.query(Port).filter(Port.normalized_key == nkey).first()
        if not existing:
            code_to_use = unlocode
            if code_to_use and db.query(Port).filter(Port.unlocode == code_to_use).first():
                code_to_use = None
            p = Port(
                name=name,
                country=country,
                country_iso2=iso2,
                region_group=region,
                unlocode=code_to_use,
                location_type=loc_type,
                normalized_key=nkey,
                notes=notes,
                is_verified=False,
                is_active=True,
            )
            db.add(p)
            db.flush()
            ports_added += 1
            if name == "Tanjung Priok":
                if not db.query(PortAlias).filter(PortAlias.normalized_alias == "jakarta").first():
                    db.add(PortAlias(port_id=p.id, alias="Jakarta", normalized_alias="jakarta", country_hint="Indonesia", country_hint_norm="indonesia"))
            if name == "Jebel Ali, Dubai":
                if not db.query(PortAlias).filter(PortAlias.normalized_alias == "jebel ali").first():
                    db.add(PortAlias(port_id=p.id, alias="Jebel Ali", normalized_alias="jebel ali", country_hint="UAE", country_hint_norm="uae"))

    # 10. Optional Admin user bootstrap
    admin_user = None
    if admin_email and admin_password:
        em = admin_email.strip().lower()
        admin_user = db.query(User).filter(User.email == em).first()
        if not admin_user:
            admin_user = User(
                email=em,
                full_name=admin_name,
                department="Administration",
                employee_code="EMP-0001",
                auth_provider="LOCAL",
                password_hash=hash_password(admin_password),
                is_active=True,
            )
            db.add(admin_user)
            db.flush()
            db.add(UserRole(user_id=admin_user.id, role_id=role_by_code["ADMIN"].id))
    else:
        admin_user = db.query(User).join(UserRole, UserRole.user_id == User.id).filter(UserRole.role_id == role_by_code["ADMIN"].id).first()

    # 11. Default Standard Import Profile (created once an admin exists)
    if admin_user and not db.query(ImportProfile).filter(ImportProfile.name == "NLG Standard v1").first():
        db.add(
            ImportProfile(
                name="NLG Standard v1",
                profile_kind="STANDARD",
                carrier_id=None,
                profile_version=1,
                layout_mode="FLAT_ROW",
                sheet_selector={"mode": "FIRST"},
                header_detection={"header_row": 1, "signature_keywords": ["carrier", "pol", "pod"]},
                column_mappings=STANDARD_IMPORT_COLUMNS,
                date_formats=["%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%m/%d/%Y"],
                defaults={"rate_category": "SPOT", "commodity": "GENERAL", "pricing_mode": "ITEMIZED"},
                is_active=True,
                created_by=admin_user.id,
            )
        )

    db.commit()
    summary["carriers_total"] = db.query(Carrier).count()
    summary["carriers_added"] = carriers_added
    summary["ports_total"] = db.query(Port).count()
    summary["ports_added"] = ports_added
    summary["equipment_total"] = db.query(EquipmentType).count()
    summary["charge_types_total"] = db.query(ChargeType).count()
    return summary


def ensure_user_with_role(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str,
    role_code: str,
    department: str,
    employee_code: Optional[str] = None,
    grant_import: bool = False,
) -> User:
    em = email.strip().lower()
    user = db.query(User).filter(User.email == em).first()
    if not user:
        user = User(
            email=em,
            full_name=full_name,
            employee_code=employee_code,
            department=department,
            auth_provider="LOCAL",
            password_hash=hash_password(password),
            is_active=True,
        )
        db.add(user)
        db.flush()
    role = db.query(Role).filter(Role.code == role_code).first()
    if role and not db.query(UserRole).filter(UserRole.user_id == user.id, UserRole.role_id == role.id).first():
        db.add(UserRole(user_id=user.id, role_id=role.id))
    if grant_import:
        imp_perm = db.query(Permission).filter(Permission.code == "rate:import").first()
        if imp_perm and not db.query(UserPermission).filter(UserPermission.user_id == user.id, UserPermission.permission_id == imp_perm.id).first():
            db.add(UserPermission(user_id=user.id, permission_id=imp_perm.id, effect="ALLOW", reason="Explicit bulk upload authorization"))
    db.commit()
    return user
