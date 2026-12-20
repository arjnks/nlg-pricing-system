FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt requirements-prod.txt ./
RUN pip install --no-cache-dir -r requirements-prod.txt

COPY app ./app
COPY scripts ./scripts
COPY alembic.ini ./
COPY alembic ./alembic
COPY start.sh ./start.sh

RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh && mkdir -p /app/storage/uploads && useradd -r -s /bin/false nlg && chown -R nlg:nlg /app
USER nlg

EXPOSE 8000
CMD ["sh", "/app/start.sh"]
