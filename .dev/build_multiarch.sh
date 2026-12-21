IMAGE_REPO="${IMAGE_REPO:-ghcr.io/skunkbandit/flame}"
docker buildx build \
  --platform linux/arm64,linux/amd64 \
  -f .docker/Dockerfile.multiarch \
  -t "$IMAGE_REPO:latest" \
  -t "$IMAGE_REPO:${1:-multiarch}" \
  --push .