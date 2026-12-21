IMAGE_REPO="${IMAGE_REPO:-ghcr.io/skunkbandit/flame}"
docker build -t "$IMAGE_REPO:latest" -t "$IMAGE_REPO:${1:-dev}" -f .docker/Dockerfile . \
  && docker push "$IMAGE_REPO:latest" && docker push "$IMAGE_REPO:${1:-dev}"