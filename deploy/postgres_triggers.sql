-- PostgreSQL 16 Database-Level Immutability & Hardening Triggers
-- Apply once after running `alembic upgrade head` in production.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Prevent DELETE or mutation of immutable columns on published/superseded freight_rate_versions
CREATE OR REPLACE FUNCTION fn_protect_rate_version()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Historical freight_rate_versions records cannot be deleted';
    END IF;

    IF OLD.status IN ('PUBLISHED', 'SUPERSEDED', 'ARCHIVED') THEN
        IF NEW.series_id IS DISTINCT FROM OLD.series_id
           OR NEW.version_no IS DISTINCT FROM OLD.version_no
           OR NEW.previous_version_id IS DISTINCT FROM OLD.previous_version_id
           OR NEW.pricing_mode IS DISTINCT FROM OLD.pricing_mode
           OR NEW.primary_currency_code IS DISTINCT FROM OLD.primary_currency_code
           OR NEW.effective_date IS DISTINCT FROM OLD.effective_date
           OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date
           OR NEW.free_time_combined_days IS DISTINCT FROM OLD.free_time_combined_days
           OR NEW.free_time_demurrage_days IS DISTINCT FROM OLD.free_time_demurrage_days
           OR NEW.free_time_detention_days IS DISTINCT FROM OLD.free_time_detention_days
           OR NEW.free_time_notes IS DISTINCT FROM OLD.free_time_notes
           OR NEW.container_weight_value IS DISTINCT FROM OLD.container_weight_value
           OR NEW.container_weight_unit IS DISTINCT FROM OLD.container_weight_unit
           OR NEW.load_port_agent_id IS DISTINCT FROM OLD.load_port_agent_id
           OR NEW.load_port_agent_name IS DISTINCT FROM OLD.load_port_agent_name
           OR NEW.remarks IS DISTINCT FROM OLD.remarks
           OR NEW.revision_reason IS DISTINCT FROM OLD.revision_reason
           OR NEW.entry_date IS DISTINCT FROM OLD.entry_date
           OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
           OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
            RAISE EXCEPTION 'Cannot mutate historical pricing fields on published/superseded rate version %', OLD.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_rate_version ON freight_rate_versions;
CREATE TRIGGER trg_protect_rate_version
BEFORE UPDATE OR DELETE ON freight_rate_versions
FOR EACH ROW EXECUTE FUNCTION fn_protect_rate_version();

-- 2. Strict append-only audit_logs
CREATE OR REPLACE FUNCTION fn_append_only_audit()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is strictly append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_append_only_audit ON audit_logs;
CREATE TRIGGER trg_append_only_audit
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION fn_append_only_audit();

-- 3. Trigram search indexes for fast POL/POD/carrier dropdown search
CREATE INDEX IF NOT EXISTS ix_ports_name_trgm ON ports USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_carriers_name_trgm ON carriers USING gin (name gin_trgm_ops);
