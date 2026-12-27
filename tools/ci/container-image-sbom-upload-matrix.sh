#!/usr/bin/env bash
# Build a GitHub Actions matrix for Dependency-Track uploads (one SBOM per container image file).
# Each entry names the production environment variable that holds its Dependency-Track parent
# project UUID: DEPENDENCY_TRACK_PARENT_<PROJECTNAME> (upper case, "-" -> "_"),
# e.g. container-agenstra-manager-api -> DEPENDENCY_TRACK_PARENT_CONTAINER_AGENSTRA_MANAGER_API.
set -euo pipefail

SBOM_DIR="${1:-dist/sboms}"
PROJECT_VERSION="${2:-0.0.0-SNAPSHOT}"

# Longest names first so multi-segment image names match correctly.
KNOWN_IMAGE_NAMES=(
  decabill-billing-console-server
  decabill-billing-api
  decabill-landingpage-server
  decabill-docs-server
  forepath-billing-console-server
  forepath-communication-api
  forepath-landingpage-server
  spirde-billing-console-server
  spirde-landingpage-server
  agenstra-billing-console-server
  agenstra-console-server
  agenstra-controller-api
  agenstra-manager-worker-microvm-guest
  agenstra-manager-worker-microvm
  agenstra-manager-egress-guard
  agenstra-manager-worker
  agenstra-manager-api
  agenstra-manager-vnc
  agenstra-manager-ssh
  agenstra-landingpage-server
  agenstra-portal-server
  agenstra-docs-server
)

include=()

shopt -s nullglob
for bom_path in "${SBOM_DIR}"/container-*.cdx.json; do
  stem="$(basename "$bom_path" .cdx.json)"
  image_part="${stem#container-}"
  projectname=""

  for image_name in "${KNOWN_IMAGE_NAMES[@]}"; do
    if [ "$image_part" = "$image_name" ] || [[ "$image_part" == "${image_name}-"* ]]; then
      projectname="container-${image_name}"
      break
    fi
  done

  if [ -z "$projectname" ]; then
    projectname="container-${image_part}"
  fi

  parentvar="DEPENDENCY_TRACK_PARENT_$(printf '%s' "$projectname" | tr 'a-z-' 'A-Z_')"

  # Basename only: publish-container-image-sboms downloads the artifact flat to workspace root.
  bom_basename="$(basename "$bom_path")"
  include+=("$(
    jq -cn \
      --arg bomfilename "$bom_basename" \
      --arg projectname "$projectname" \
      --arg projectversion "$PROJECT_VERSION" \
      --arg parentvar "$parentvar" \
      '{bomfilename: $bomfilename, projectname: $projectname, projectversion: $projectversion, parentvar: $parentvar}'
  )")
done

if [ "${#include[@]}" -eq 0 ]; then
  printf '%s' '{"include":[]}'
  exit 0
fi

printf '%s' "$(printf '%s\n' "${include[@]}" | jq -sc '{include: .}')"
