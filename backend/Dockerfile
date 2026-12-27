FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend /app/backend
COPY data /app/data
WORKDIR /app/backend
ENV PYTHONUNBUFFERED=1
CMD ["sh","-c","alembic upgrade head && python -m twiggy.seed && uvicorn twiggy.main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
