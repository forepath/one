import { SWARM_MARKER_FILE } from './container-swarm.constants';

/** Compose labels set by `docker compose` on containers, networks and volumes. */
export const COMPOSE_PROJECT_LABEL = 'com.docker.compose.project';

/** Exit code of the listing when the Docker daemon does not answer (binary present). */
export const DOCKER_NOT_RUNNING_EXIT_CODE = 125;

/** Sections of the one SSH command that lists every resource (see `CONTAINER_MANAGER_RESOURCES_COMMAND`). */
export const RESOURCE_SECTIONS = ['info', 'marker', 'ps', 'inspect', 'stats', 'images', 'volumes', 'networks'] as const;

export type ResourceSection = (typeof RESOURCE_SECTIONS)[number];

/**
 * Read-only listing of all Docker resources in one SSH round trip. Every id list comes from Docker itself (no user
 * input); empty lists print `[]` instead of calling `inspect` without arguments.
 */
export const CONTAINER_MANAGER_RESOURCES_COMMAND = [
  // Without these checks a missing binary or a stopped daemon would look like an empty host (the id lists stay empty).
  `command -v docker >/dev/null 2>&1 || exit 127`,
  `docker info >/dev/null 2>&1 || { echo 'docker: daemon not reachable' >&2; exit ${DOCKER_NOT_RUNNING_EXIT_CODE}; }`,
  `echo '@@info'; docker info --format '{{json .}}'`,
  `echo '@@marker'; cat ${SWARM_MARKER_FILE} 2>/dev/null; echo`,
  `echo '@@ps'; docker ps -a --no-trunc --format '{{json .}}'`,
  `echo '@@inspect'; ids=$(docker ps -aq --no-trunc); if [ -n "$ids" ]; then docker inspect $ids; else echo '[]'; fi`,
  `echo '@@stats'; docker stats --no-stream --no-trunc --format '{{json .}}'`,
  `echo '@@images'; docker image ls --no-trunc --format '{{json .}}'`,
  `echo '@@volumes'; v=$(docker volume ls -q); if [ -n "$v" ]; then docker volume inspect $v; else echo '[]'; fi`,
  `echo '@@networks'; n=$(docker network ls -q --no-trunc); if [ -n "$n" ]; then docker network inspect $n; else echo '[]'; fi`,
].join('; ');
