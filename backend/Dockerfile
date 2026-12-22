FROM python:3.11-slim

WORKDIR /app

COPY pyproject.toml ./
COPY pochi ./pochi

RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch \
    && pip install --no-cache-dir .

ENV POCHI_CACHE_DIR=/data/.pochi

EXPOSE 8000

CMD ["uvicorn", "pochi.main:app", "--host", "0.0.0.0", "--port", "8000"]