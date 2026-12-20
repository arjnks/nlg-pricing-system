"""Object storage adapter: Cloudflare R2 (S3-compatible) when configured, local disk fallback for dev/tests."""
from pathlib import Path
from typing import Optional

from app.core.config import get_settings


def _r2_configured() -> bool:
    s = get_settings()
    return bool(s.R2_BUCKET_NAME and s.R2_ENDPOINT_URL and s.R2_ACCESS_KEY_ID and s.R2_SECRET_ACCESS_KEY)


def _s3_client():
    import boto3
    from botocore.config import Config

    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=s.R2_ENDPOINT_URL,
        aws_access_key_id=s.R2_ACCESS_KEY_ID,
        aws_secret_access_key=s.R2_SECRET_ACCESS_KEY,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )


def save_upload(object_key: str, data: bytes, content_type: str = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") -> str:
    s = get_settings()
    if _r2_configured():
        client = _s3_client()
        client.put_object(
            Bucket=s.R2_BUCKET_NAME,
            Key=object_key,
            Body=data,
            ContentType=content_type,
        )
        return f"r2://{s.R2_BUCKET_NAME}/{object_key}"

    upload_dir = Path(s.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)
    (upload_dir / object_key).write_bytes(data)
    return object_key


def read_upload(object_key: str) -> Optional[bytes]:
    s = get_settings()
    if object_key.startswith("r2://"):
        _, rest = object_key.split("r2://", 1)
        bucket, key = rest.split("/", 1)
        client = _s3_client()
        try:
            resp = client.get_object(Bucket=bucket, Key=key)
            return resp["Body"].read()
        except Exception:
            return None

    if _r2_configured():
        client = _s3_client()
        try:
            resp = client.get_object(Bucket=s.R2_BUCKET_NAME, Key=object_key)
            return resp["Body"].read()
        except Exception:
            return None

    file_path = Path(s.UPLOAD_DIR) / object_key
    if not file_path.exists():
        return None
    return file_path.read_bytes()
