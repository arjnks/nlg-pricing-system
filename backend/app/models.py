import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, PortableJSON, utc_now


def new_uuid() -> str:
    return str(uuid.uuid4())


# ---------------------------------------------------------------------------
# Identity, RBAC & Configuration
# ---------------------------------------------------------------------------

class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    employee_code: Mapped[Optional[str]] = mapped_column(String(40), unique=True, nullable=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    department: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    auth_provider: Mapped[str] = mapped_column(String(30), nullable=False, default="LOCAL")
    external_subject: Mapped[Optional[str]] = mapped_column(String(255), unique=True, nullable=True)
    password_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    role_links: Mapped[List["UserRole"]] = relationship(back_populates="user", foreign_keys="UserRole.user_id")
    permission_overrides: Mapped[List["UserPermission"]] = relationship(
        back_populates="user", foreign_keys="UserPermission.user_id"
    )


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    permission_links: Mapped[List["RolePermission"]] = relationship(back_populates="role", cascade="all, delete-orphan")


class Permission(Base):
    __tablename__ = "permissions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    module: Mapped[str] = mapped_column(String(50), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role_id: Mapped[str] = mapped_column(String(36), ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True)
    permission_id: Mapped[str] = mapped_column(String(36), ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True)

    role: Mapped["Role"] = relationship(back_populates="permission_links")
    permission: Mapped["Permission"] = relationship()


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True)
    role_id: Mapped[str] = mapped_column(String(36), ForeignKey("roles.id", ondelete="RESTRICT"), primary_key=True)
    assigned_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    user: Mapped["User"] = relationship(back_populates="role_links", foreign_keys=[user_id])
    role: Mapped["Role"] = relationship()


class UserPermission(Base):
    __tablename__ = "user_permissions"
    __table_args__ = (CheckConstraint("effect IN ('ALLOW', 'DENY')", name="ck_user_perm_effect"),)

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), primary_key=True)
    permission_id: Mapped[str] = mapped_column(String(36), ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True)
    effect: Mapped[str] = mapped_column(String(10), nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    granted_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    user: Mapped["User"] = relationship(back_populates="permission_overrides", foreign_keys=[user_id])
    permission: Mapped["Permission"] = relationship()


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    user_agent: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[dict | list | str | int | float | bool | None] = mapped_column(PortableJSON, nullable=False)
    value_type: Mapped[str] = mapped_column(String(20), nullable=False, default="STRING")
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


# ---------------------------------------------------------------------------
# Master Data
# ---------------------------------------------------------------------------

class Carrier(Base):
    __tablename__ = "carriers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    scac_code: Mapped[Optional[str]] = mapped_column(String(10), unique=True, nullable=True)
    carrier_type: Mapped[Optional[str]] = mapped_column(String(30), nullable=True, default="UNKNOWN")
    website: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    aliases: Mapped[List["CarrierAlias"]] = relationship(back_populates="carrier", cascade="all, delete-orphan")


class CarrierAlias(Base):
    __tablename__ = "carrier_aliases"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    carrier_id: Mapped[str] = mapped_column(String(36), ForeignKey("carriers.id", ondelete="CASCADE"), nullable=False, index=True)
    alias: Mapped[str] = mapped_column(String(160), nullable=False)
    normalized_alias: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    source: Mapped[str] = mapped_column(String(40), nullable=False, default="MANUAL")

    carrier: Mapped["Carrier"] = relationship(back_populates="aliases")


class Port(Base):
    __tablename__ = "ports"
    __table_args__ = (
        CheckConstraint("location_type IN ('SEAPORT', 'INLAND_ICD', 'COMBINED_COMPLEX')", name="ck_port_location_type"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    country: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    country_iso2: Mapped[Optional[str]] = mapped_column(String(2), nullable=True)
    region_group: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    unlocode: Mapped[Optional[str]] = mapped_column(String(5), unique=True, nullable=True)
    location_type: Mapped[str] = mapped_column(String(30), nullable=False, default="SEAPORT")
    normalized_key: Mapped[str] = mapped_column(String(280), unique=True, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)

    aliases: Mapped[List["PortAlias"]] = relationship(back_populates="port", cascade="all, delete-orphan")


class PortAlias(Base):
    __tablename__ = "port_aliases"
    __table_args__ = (UniqueConstraint("normalized_alias", "country_hint_norm", name="uq_port_alias_country"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    port_id: Mapped[str] = mapped_column(String(36), ForeignKey("ports.id", ondelete="CASCADE"), nullable=False, index=True)
    alias: Mapped[str] = mapped_column(String(160), nullable=False)
    normalized_alias: Mapped[str] = mapped_column(String(160), nullable=False)
    country_hint: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    country_hint_norm: Mapped[str] = mapped_column(String(120), nullable=False, default="")

    port: Mapped["Port"] = relationship(back_populates="aliases")


class LoadPortAgent(Base):
    __tablename__ = "load_port_agents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    country: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    contact_info: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class EquipmentType(Base):
    __tablename__ = "equipment_types"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    teu_factor: Mapped[Decimal] = mapped_column(Numeric(4, 2), nullable=False, default=Decimal("1.00"))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class ChargeType(Base):
    __tablename__ = "charge_types"
    __table_args__ = (
        CheckConstraint(
            "default_basis IN ('PER_CONTAINER', 'PER_TEU', 'PER_BL', 'PER_SHIPMENT', 'PER_MT', 'FLAT', 'UNKNOWN')",
            name="ck_charge_type_basis",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_basic: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_lumpsum: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    default_basis: Mapped[str] = mapped_column(String(30), nullable=False, default="UNKNOWN")
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class Commodity(Base):
    __tablename__ = "commodities"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    is_restricted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class RateCategory(Base):
    __tablename__ = "rate_categories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class Currency(Base):
    __tablename__ = "currencies"

    code: Mapped[str] = mapped_column(String(3), primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    symbol: Mapped[str] = mapped_column(String(10), nullable=False)
    minor_unit: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=2)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


# ---------------------------------------------------------------------------
# Freight Rates & Bitemporal Immutable Versioning
# ---------------------------------------------------------------------------

class FreightRateSeries(Base):
    __tablename__ = "freight_rate_series"
    __table_args__ = (
        CheckConstraint("pol_id <> pod_id", name="ck_series_pol_pod_diff"),
        Index("ix_series_route_lookup", "pol_id", "pod_id", "equipment_type_id", "commodity_id", "rate_category_id"),
        Index("ix_series_carrier_route", "carrier_id", "pol_id", "pod_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    carrier_id: Mapped[str] = mapped_column(String(36), ForeignKey("carriers.id", ondelete="RESTRICT"), nullable=False)
    pol_id: Mapped[str] = mapped_column(String(36), ForeignKey("ports.id", ondelete="RESTRICT"), nullable=False)
    pod_id: Mapped[str] = mapped_column(String(36), ForeignKey("ports.id", ondelete="RESTRICT"), nullable=False)
    equipment_type_id: Mapped[str] = mapped_column(String(36), ForeignKey("equipment_types.id", ondelete="RESTRICT"), nullable=False)
    rate_category_id: Mapped[str] = mapped_column(String(36), ForeignKey("rate_categories.id", ondelete="RESTRICT"), nullable=False)
    commodity_id: Mapped[str] = mapped_column(String(36), ForeignKey("commodities.id", ondelete="RESTRICT"), nullable=False)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    carrier: Mapped["Carrier"] = relationship()
    pol: Mapped["Port"] = relationship(foreign_keys=[pol_id])
    pod: Mapped["Port"] = relationship(foreign_keys=[pod_id])
    equipment_type: Mapped["EquipmentType"] = relationship()
    rate_category: Mapped["RateCategory"] = relationship()
    commodity: Mapped["Commodity"] = relationship()
    versions: Mapped[List["FreightRateVersion"]] = relationship(
        back_populates="series", order_by="FreightRateVersion.version_no.desc()"
    )


class FreightRateVersion(Base):
    __tablename__ = "freight_rate_versions"
    __table_args__ = (
        UniqueConstraint("series_id", "version_no", name="uq_rate_series_version"),
        CheckConstraint("expiry_date >= effective_date", name="ck_version_dates"),
        CheckConstraint(
            "status IN ('DRAFT', 'PENDING_APPROVAL', 'PUBLISHED', 'REJECTED', 'SUPERSEDED', 'ARCHIVED')",
            name="ck_version_status",
        ),
        CheckConstraint(
            "pricing_mode IN ('ITEMIZED', 'ALL_IN_LUMPSUM', 'ITEMIZED_PLUS_LUMPSUM')",
            name="ck_version_pricing_mode",
        ),
        CheckConstraint("source_type IN ('MANUAL', 'EXCEL_IMPORT')", name="ck_version_source_type"),
        Index("ix_versions_validity_status", "effective_date", "expiry_date", "status"),
        Index("ix_versions_series_submitted", "series_id", "submitted_at", "version_no"),
        Index("ix_versions_entry_date", "entry_date", "submitted_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    series_id: Mapped[str] = mapped_column(String(36), ForeignKey("freight_rate_series.id", ondelete="RESTRICT"), nullable=False)
    version_no: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    previous_version_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("freight_rate_versions.id", ondelete="RESTRICT"), nullable=True)

    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PUBLISHED")
    pricing_mode: Mapped[str] = mapped_column(String(30), nullable=False, default="ITEMIZED")
    primary_currency_code: Mapped[str] = mapped_column(String(3), ForeignKey("currencies.code", ondelete="RESTRICT"), nullable=False)

    effective_date: Mapped[date] = mapped_column(Date, nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)

    free_time_combined_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    free_time_demurrage_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    free_time_detention_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    free_time_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    container_weight_value: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 3), nullable=True)
    container_weight_unit: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    load_port_agent_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("load_port_agents.id", ondelete="RESTRICT"), nullable=True)
    load_port_agent_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)

    remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    revision_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    source_type: Mapped[str] = mapped_column(String(20), nullable=False, default="MANUAL")
    import_batch_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("import_batches.id", ondelete="RESTRICT"), nullable=True)
    import_row_no: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    entry_date: Mapped[date] = mapped_column(Date, nullable=False)
    submitted_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    superseded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    approved_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    series: Mapped["FreightRateSeries"] = relationship(back_populates="versions")
    charge_lines: Mapped[List["RateChargeLine"]] = relationship(back_populates="rate_version", cascade="all, delete-orphan")
    submitter: Mapped["User"] = relationship(foreign_keys=[submitted_by])
    approver: Mapped[Optional["User"]] = relationship(foreign_keys=[approved_by])


class RateChargeLine(Base):
    __tablename__ = "rate_charge_lines"
    __table_args__ = (
        UniqueConstraint("rate_version_id", "charge_type_id", name="uq_version_charge_type"),
        CheckConstraint("value_type IN ('FLAT_AMOUNT', 'PERCENT_OF_BASIC')", name="ck_charge_value_type"),
        CheckConstraint(
            "charge_basis IN ('PER_CONTAINER', 'PER_TEU', 'PER_BL', 'PER_SHIPMENT', 'PER_MT', 'FLAT', 'UNKNOWN')",
            name="ck_charge_line_basis",
        ),
        CheckConstraint("amount IS NULL OR amount >= 0", name="ck_charge_amount_nonneg"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    rate_version_id: Mapped[str] = mapped_column(String(36), ForeignKey("freight_rate_versions.id", ondelete="RESTRICT"), nullable=False, index=True)
    charge_type_id: Mapped[str] = mapped_column(String(36), ForeignKey("charge_types.id", ondelete="RESTRICT"), nullable=False)
    currency_code: Mapped[str] = mapped_column(String(3), ForeignKey("currencies.code", ondelete="RESTRICT"), nullable=False)
    value_type: Mapped[str] = mapped_column(String(24), nullable=False, default="FLAT_AMOUNT")
    amount: Mapped[Optional[Decimal]] = mapped_column(Numeric(14, 4), nullable=True)
    charge_basis: Mapped[str] = mapped_column(String(30), nullable=False, default="UNKNOWN")
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    rate_version: Mapped["FreightRateVersion"] = relationship(back_populates="charge_lines")
    charge_type: Mapped["ChargeType"] = relationship()


# ---------------------------------------------------------------------------
# Configurable Excel Import Engine Tables
# ---------------------------------------------------------------------------

class ImportProfile(Base):
    __tablename__ = "import_profiles"
    __table_args__ = (
        UniqueConstraint("name", "profile_version", name="uq_import_profile_ver"),
        CheckConstraint("profile_kind IN ('STANDARD', 'CARRIER_SPECIFIC')", name="ck_import_profile_kind"),
        CheckConstraint("layout_mode IN ('FLAT_ROW', 'EQUIPMENT_MATRIX')", name="ck_import_layout_mode"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    profile_kind: Mapped[str] = mapped_column(String(20), nullable=False)
    carrier_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("carriers.id", ondelete="SET NULL"), nullable=True)
    profile_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    layout_mode: Mapped[str] = mapped_column(String(25), nullable=False, default="FLAT_ROW")
    sheet_selector: Mapped[dict] = mapped_column(PortableJSON, nullable=False, default=dict)
    header_detection: Mapped[dict] = mapped_column(PortableJSON, nullable=False, default=dict)
    column_mappings: Mapped[dict] = mapped_column(PortableJSON, nullable=False, default=dict)
    date_formats: Mapped[list] = mapped_column(PortableJSON, nullable=False, default=list)
    defaults: Mapped[dict] = mapped_column(PortableJSON, nullable=False, default=dict)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class ImportBatch(Base):
    __tablename__ = "import_batches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_object_key: Mapped[str] = mapped_column(String(255), nullable=False)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    uploaded_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    profile_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("import_profiles.id", ondelete="SET NULL"), nullable=True)
    detected_carrier_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("carriers.id", ondelete="SET NULL"), nullable=True)
    commit_mode: Mapped[str] = mapped_column(String(25), nullable=False, default="PARTIAL_VALID_ONLY")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="UPLOADED")
    total_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    valid_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    success_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    failed_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    detected_headers: Mapped[Optional[list]] = mapped_column(PortableJSON, nullable=True)
    applied_mapping: Mapped[Optional[dict]] = mapped_column(PortableJSON, nullable=True)
    error_summary: Mapped[Optional[dict]] = mapped_column(PortableJSON, nullable=True)
    confirmed_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    rows: Mapped[List["ImportRow"]] = relationship(back_populates="batch", cascade="all, delete-orphan")
    uploader: Mapped["User"] = relationship(foreign_keys=[uploaded_by])
    detected_carrier: Mapped[Optional["Carrier"]] = relationship()


class ImportRow(Base):
    __tablename__ = "import_rows"
    __table_args__ = (Index("ix_import_rows_batch_status", "batch_id", "validation_status", "source_row_no"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    batch_id: Mapped[str] = mapped_column(String(36), ForeignKey("import_batches.id", ondelete="CASCADE"), nullable=False)
    sheet_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    source_row_no: Mapped[int] = mapped_column(Integer, nullable=False)
    raw_payload: Mapped[dict] = mapped_column(PortableJSON, nullable=False)
    normalized_payload: Mapped[Optional[dict]] = mapped_column(PortableJSON, nullable=True)
    validation_status: Mapped[str] = mapped_column(String(24), nullable=False, default="ERROR")
    errors: Mapped[list] = mapped_column(PortableJSON, nullable=False, default=list)
    duplicate_of_version_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("freight_rate_versions.id", ondelete="SET NULL"), nullable=True)
    created_rate_version_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("freight_rate_versions.id", ondelete="SET NULL"), nullable=True)

    batch: Mapped["ImportBatch"] = relationship(back_populates="rows")


# ---------------------------------------------------------------------------
# Exchange Rates & Manual Overrides
# ---------------------------------------------------------------------------

class ExchangeRate(Base):
    __tablename__ = "exchange_rates"
    __table_args__ = (
        UniqueConstraint("base_currency_code", "target_currency_code", "rate_date", "provider", "source_type", name="uq_fx_snapshot"),
        CheckConstraint("base_currency_code <> target_currency_code", name="ck_fx_diff_ccy"),
        CheckConstraint("rate > 0", name="ck_fx_positive"),
        Index("ix_fx_pair_date", "base_currency_code", "target_currency_code", "rate_date"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    base_currency_code: Mapped[str] = mapped_column(String(3), ForeignKey("currencies.code", ondelete="RESTRICT"), nullable=False)
    target_currency_code: Mapped[str] = mapped_column(String(3), ForeignKey("currencies.code", ondelete="RESTRICT"), nullable=False)
    rate: Mapped[Decimal] = mapped_column(Numeric(18, 8), nullable=False)
    rate_date: Mapped[date] = mapped_column(Date, nullable=False)
    provider: Mapped[str] = mapped_column(String(60), nullable=False)
    source_type: Mapped[str] = mapped_column(String(30), nullable=False, default="API_SCHEDULED")
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    raw_metadata: Mapped[Optional[dict]] = mapped_column(PortableJSON, nullable=True)


class FxOverride(Base):
    __tablename__ = "fx_overrides"
    __table_args__ = (
        CheckConstraint("base_currency_code <> target_currency_code", name="ck_fx_ov_diff_ccy"),
        CheckConstraint("override_rate > 0", name="ck_fx_ov_positive"),
        Index("ix_fx_ov_lookup", "base_currency_code", "target_currency_code", "effective_date"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    base_currency_code: Mapped[str] = mapped_column(String(3), ForeignKey("currencies.code", ondelete="RESTRICT"), nullable=False)
    target_currency_code: Mapped[str] = mapped_column(String(3), ForeignKey("currencies.code", ondelete="RESTRICT"), nullable=False)
    effective_date: Mapped[date] = mapped_column(Date, nullable=False)
    override_rate: Mapped[Decimal] = mapped_column(Numeric(18, 8), nullable=False)
    previous_snapshot_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("exchange_rates.id", ondelete="SET NULL"), nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    creator: Mapped["User"] = relationship()


class FxSyncLog(Base):
    __tablename__ = "fx_sync_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    provider: Mapped[str] = mapped_column(String(60), nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="OK")
    rates_inserted: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


# ---------------------------------------------------------------------------
# Append-Only Audit Log
# ---------------------------------------------------------------------------

class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_occurred", "occurred_at"),
        Index("ix_audit_entity", "entity_type", "entity_id", "occurred_at"),
        Index("ix_audit_actor", "actor_user_id", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(Integer().with_variant(BigInteger(), "postgresql"), primary_key=True, autoincrement=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    actor_user_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    actor_type: Mapped[str] = mapped_column(String(20), nullable=False, default="USER")
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    request_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    before_state: Mapped[Optional[dict]] = mapped_column(PortableJSON, nullable=True)
    after_state: Mapped[Optional[dict]] = mapped_column(PortableJSON, nullable=True)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    actor: Mapped[Optional["User"]] = relationship()


# ---------------------------------------------------------------------------
# Application-Level Immutability Guards (complement PostgreSQL triggers)
# ---------------------------------------------------------------------------

IMMUTABLE_RATE_COLS = {
    "series_id", "version_no", "previous_version_id", "pricing_mode",
    "primary_currency_code", "effective_date", "expiry_date",
    "free_time_combined_days", "free_time_demurrage_days", "free_time_detention_days",
    "free_time_notes", "container_weight_value", "container_weight_unit",
    "load_port_agent_id", "load_port_agent_name", "remarks", "revision_reason", "source_type", "import_batch_id",
    "import_row_no", "entry_date", "submitted_by", "submitted_at",
}


@event.listens_for(FreightRateVersion, "before_delete")
def _prevent_rate_version_delete(mapper, connection, target):
    raise ValueError("Historical freight_rate_versions records cannot be deleted.")


@event.listens_for(AuditLog, "before_update")
def _prevent_audit_update(mapper, connection, target):
    raise ValueError("audit_logs is append-only; updates are forbidden.")


@event.listens_for(AuditLog, "before_delete")
def _prevent_audit_delete(mapper, connection, target):
    raise ValueError("audit_logs is append-only; deletes are forbidden.")
