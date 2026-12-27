#!/usr/bin/env sh
set -e

# Generates embedding_pb2.py and embedding_pb2_grpc.py from the shared
# proto/embedding.proto into app/, so server.py imports them as ordinary
# generated modules. Runs automatically during the Docker build (see
# Dockerfile); can also be run locally for dev:
#   cd embedding-service && ./generate_grpc.sh

python -m grpc_tools.protoc \
  -I proto \
  --python_out=app \
  --grpc_python_out=app \
  proto/embedding.proto

echo "Generated app/embedding_pb2.py and app/embedding_pb2_grpc.py"
