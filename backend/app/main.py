from contextlib import asynccontextmanager
import uuid

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.routes import admin, auth, dashboard, enquiry, exports, fx, imports, masters, rates
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.services.fx_service import sync_exchange_rates

settings = get_settings()
_scheduler: BackgroundScheduler | None = None


def _scheduled_fx_job():
    db = SessionLocal()
    try:
        sync_exchange_rates(db)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _scheduler
    # Ensure schema exists in local dev SQLite runs (production uses Alembic migrations)
    if settings.APP_ENV != "production":
        Base.metadata.create_all(bind=engine)

    if settings.FX_SCHEDULER_ENABLED and settings.APP_ENV != "test":
        _scheduler = BackgroundScheduler(timezone="UTC")
        _scheduler.add_job(_scheduled_fx_job, "interval", hours=settings.FX_SYNC_INTERVAL_HOURS, id="fx_sync_job", replace_existing=True)
        _scheduler.start()
    yield
    if _scheduler and _scheduler.running:
        _scheduler.shutdown(wait=False)


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/api/docs" if settings.APP_ENV != "production" else None,
    redoc_url=None,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers_and_request_id(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
    response = await call_next(request)
    response.headers["X-Request-ID"] = req_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/health/live", tags=["Health"])
def health_live():
    return {"status": "ok"}


@app.get("/health/ready", tags=["Health"])
def health_ready():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "ready"}
    except Exception as exc:
        return JSONResponse(status_code=503, content={"status": "unavailable", "detail": str(exc)})


for router in (
    auth.router,
    dashboard.router,
    masters.router,
    rates.router,
    enquiry.router,
    imports.router,
    exports.router,
    fx.router,
    admin.router,
):
    app.include_router(router, prefix=settings.API_PREFIX)
