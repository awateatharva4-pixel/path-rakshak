# Unified 2-stage container: builds React SPA (Stage 1) and serves API + SPA from pure-Python FastAPI (Stage 2).
# Build context must be `app/`:
#   docker build -f app/Dockerfile -t path-rakshak app
#   docker run --rm -p 8000:8000 path-rakshak

# --- Stage 1: Frontend SPA Build ---
FROM node:20-alpine AS frontend-builder

WORKDIR /fe

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
ENV VITE_API_BASE_URL=""
RUN npm run build \
    && for f in /fe/dist/assets/*.js /fe/dist/assets/*.css; do if [ -f "$f" ]; then gzip -c -6 "$f" > "$f.gz"; fi; done

# --- Stage 2: Pure-Python Backend + Static SPA Runtime ---
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/app \
    PR_DATA_DIR=/app/app/data \
    PR_FRONTEND_DIST=/app/app/frontend/dist \
    PR_ALLOW_DEMO_BURST=0 \
    PR_STARTUP_BENCHMARK=0 \
    PR_MAX_CONCURRENT_SOLVES=1

WORKDIR /app

COPY backend/requirements.txt /app/app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/app/backend/requirements.txt

COPY __init__.py /app/app/__init__.py
COPY backend/ /app/app/backend/
COPY data/ /app/app/data/
COPY --from=frontend-builder /fe/dist /app/app/frontend/dist

RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=8s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; p = os.environ.get('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{p}/health', timeout=6).read()"

CMD ["sh", "-c", "exec uvicorn app.backend.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --loop uvloop --http httptools --timeout-keep-alive 65 --no-server-header --no-access-log"]
