#!/bin/sh
set -eu

# Run migrations quickly; skip full master-data seed on warm restarts once seeded (unless NLG_ADMIN_PASSWORD is supplied)
if [ "${SKIP_MIGRATIONS_ON_BOOT:-false}" != "true" ]; then
  alembic upgrade head
fi

NEEDS_SEED=$(python -c "
import os
from sqlalchemy import text
from app.core.database import engine
if os.getenv('NLG_ADMIN_PASSWORD'):
    print('yes')
else:
    with engine.connect() as c:
        cnt = c.execute(text('SELECT count(*) FROM carriers')).scalar() or 0
        print('yes' if cnt == 0 else 'no')
")

if [ "$NEEDS_SEED" = "yes" ]; then
  python -m app.cli seed
fi

exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1
