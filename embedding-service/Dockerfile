# Build context is the repository ROOT (see docker-compose.yml / CI), so
# this image can COPY the shared proto/ directory as well as
# embedding-service/.
FROM python:3.12-slim AS base
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends gcc && rm -rf /var/lib/apt/lists/*

COPY embedding-service/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY proto ./proto
COPY embedding-service/generate_grpc.sh ./
RUN mkdir -p app && chmod +x generate_grpc.sh && ./generate_grpc.sh

COPY embedding-service/app ./app

EXPOSE 50051
CMD ["python", "-m", "app.server"]
