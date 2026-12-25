# One image: the API also serves the built frontend.
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY ml/chakra_ml ml/chakra_ml
COPY backend/app backend/app
COPY backend/run_backend.py backend/
COPY models models
COPY data/demo data/demo
COPY data/live data/live
COPY data/history.json data/history.json
COPY --from=web /web/dist frontend/dist
# The server writes only here: the latest live scan
RUN useradd --create-home chakra && install -d -o chakra data/live_cache
USER chakra
ENV BACKEND_HOST=0.0.0.0 BACKEND_PORT=8000
EXPOSE 8000
HEALTHCHECK CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["python", "backend/run_backend.py"]
