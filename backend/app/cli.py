import argparse
import os
import sys

from app.core.database import Base, SessionLocal, engine
from app.services.fx_service import sync_exchange_rates
from app.services.master_data_seed import ensure_user_with_role, seed_all


def main():
    parser = argparse.ArgumentParser(description="NLG Freight Pricing System CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init-db", help="Create database tables from SQLAlchemy models")

    p_seed = sub.add_parser("seed", help="Seed master data, roles, permissions, and settings")
    p_seed.add_argument("--admin-email", default=os.getenv("NLG_ADMIN_EMAIL"))
    p_seed.add_argument("--admin-password", default=os.getenv("NLG_ADMIN_PASSWORD"))
    p_seed.add_argument("--admin-name", default=os.getenv("NLG_ADMIN_NAME", "System Administrator"))

    p_admin = sub.add_parser("create-user", help="Create or update an employee account")
    p_admin.add_argument("--email", required=True)
    p_admin.add_argument("--name", required=True)
    p_admin.add_argument("--password", required=True)
    p_admin.add_argument("--role", choices=["ADMIN", "PRICING", "GENERAL"], required=True)
    p_admin.add_argument("--department", default="Operations")
    p_admin.add_argument("--grant-import", action="store_true")

    sub.add_parser("sync-fx", help="Fetch latest FX snapshots from Frankfurter v2")

    args = parser.parse_args()
    if args.cmd == "init-db":
        Base.metadata.create_all(bind=engine)
        print("Database schema initialized.")
    elif args.cmd == "seed":
        Base.metadata.create_all(bind=engine)
        with SessionLocal() as db:
            res = seed_all(db, admin_email=args.admin_email, admin_password=args.admin_password, admin_name=args.admin_name)
            print("Seed completed:", res)
    elif args.cmd == "create-user":
        with SessionLocal() as db:
            u = ensure_user_with_role(
                db,
                email=args.email,
                full_name=args.name,
                password=args.password,
                role_code=args.role,
                department=args.department,
                grant_import=args.grant_import,
            )
            print(f"User ready: {u.email} ({args.role}, import={args.grant_import})")
    elif args.cmd == "sync-fx":
        with SessionLocal() as db:
            print("FX sync:", sync_exchange_rates(db))
    else:
        sys.exit(1)


if __name__ == "__main__":
    main()
