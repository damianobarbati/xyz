#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
shopt -s nullglob

if [[ -f .env ]]; then
  set -a
  source .env
  set +a
fi

read_namespace() {
  kubectl create --dry-run=client --validate=false -f k8s/0-core.yml -o json |
    jq -ser 'first(.[] | select(.kind == "Namespace") | .metadata.name) // error("Missing Namespace in k8s/0-core.yml")'
}

read_registry_user() {
  gh api user --jq .login
}

make_image_prefix() {
  local registry_user="$1" namespace="$2"
  printf 'ghcr.io/%s/%s-' "$registry_user" "$namespace" | tr '[:upper:]' '[:lower:]'
}

list_project_images() {
  local image_prefix="$1" manifest
  local manifests=()

  for manifest in k8s/*.yml; do
    manifests+=(-f "$manifest")
  done

  kubectl create --dry-run=client --validate=false "${manifests[@]}" -o json |
    jq -sr --arg prefix "$image_prefix" '
      [
        .[]
        | (.spec.template.spec // .spec.jobTemplate.spec.template.spec // {})
        | (.containers[]?, .initContainers[]?)
        | .image
        | select(startswith($prefix) and endswith(":latest"))
      ] | unique[]
    '
}

login_to_registry() {
  printf '%s' "$GH_TOKEN" | docker login ghcr.io --username "$1" --password-stdin
}

build_and_push_images() {
  local image_prefix="$1" images="$2" image service dockerfile target
  local target_options=()

  while IFS= read -r image; do
    [[ -n "$image" ]] || continue
    service="${image#"$image_prefix"}"
    service="${service%:latest}"
    dockerfile="packages/$service/Dockerfile"
    target_options=()

    if [[ ! -f "$dockerfile" ]]; then
      dockerfile=Dockerfile
      target="$service"
      target_options=(--target "$target")
    elif grep -Eiq '^FROM[[:space:]].*[[:space:]]AS[[:space:]]+runtime[[:space:]]*$' "$dockerfile"; then
      target_options=(--target runtime)
    fi

    docker buildx build --platform linux/amd64 --file "$dockerfile" \
      ${target_options[@]+"${target_options[@]}"} --tag "$image" --push .
  done <<< "$images"
}

apply_secrets() {
  local namespace="$1" registry_user="$2"

  printf '%s' "$GH_TOKEN" |
    jq -Rs --arg user "$registry_user" '{
      apiVersion: "v1",
      kind: "Secret",
      metadata: {name: "ghcr-pull"},
      type: "kubernetes.io/dockerconfigjson",
      data: {
        ".dockerconfigjson": ({auths: {"ghcr.io": {auth: (($user + ":" + .) | @base64)}}} | tojson | @base64)
      }
    }' | kubectl apply --namespace "$namespace" --server-side -f -

  kubectl create secret generic "$namespace-secrets" --namespace "$namespace" \
    --from-env-file=production.env --dry-run=client -o yaml |
    kubectl apply --namespace "$namespace" --server-side -f -
}

deploy_manifest() {
  local resources resource
  resources="$(kubectl apply -f "$1" -o name)"

  while IFS= read -r resource; do
    case "$resource" in
      deployment.apps/*)
        kubectl rollout restart "$resource"
        kubectl rollout status "$resource" --timeout=10m
        ;;
    esac
  done <<< "$resources"
}

deploy_workloads() {
  local manifest

  for manifest in k8s/*.yml; do
    case "$manifest" in
      k8s/0-core.yml) continue ;;
    esac
    deploy_manifest "$manifest"
  done
}

main() {
  local namespace registry_user image_prefix images

  if [[ "$#" -ne 0 || ! -f k8s/0-core.yml || ! -f production.env ]]; then
    printf '%s\n' 'Run ops/deploy.sh without arguments from the repository root with production.env configured.' >&2
    exit 1
  fi

  : "${GH_TOKEN:?Set GH_TOKEN before deployment}"
  namespace="$(read_namespace)"
  registry_user="$(read_registry_user)"
  image_prefix="$(make_image_prefix "$registry_user" "$namespace")"
  images="$(list_project_images "$image_prefix")"

  if [[ -z "$images" ]]; then
    printf '%s\n' "No application images found for $image_prefix" >&2
    exit 1
  fi

  login_to_registry "$registry_user"
  build_and_push_images "$image_prefix" "$images"
  kubectl apply --namespace "$namespace" -f k8s/0-core.yml
  kubens "$namespace"
  apply_secrets "$namespace" "$registry_user"
  deploy_workloads
}

main "$@"
