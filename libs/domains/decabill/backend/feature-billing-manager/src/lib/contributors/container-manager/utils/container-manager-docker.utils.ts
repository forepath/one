import {
  buildHostDockerInstallScript,
  buildHostPackageLockScript,
  buildHostPackageManagerScript,
} from '@forepath/decabill/backend/util-contributor-host';

/**
 * Makes sure Docker and the compose plugin run on a host (pure; exported for tests). Waits for cloud-init first, so it
 * never races the installs of integrated stacks (their cloud-init installs Docker itself), then installs Docker with the
 * same host toolkit the stacks use when it is missing (apt images: Docker's convenience script; Rocky, Alma and CentOS
 * Stream: the Docker CE repository), holding the host package lock shared by the add-ons. Install output goes to
 * /tmp/decabill-docker-install.log. Prints `DOCKER_READY` on success.
 */
export const DOCKER_ENSURE_SCRIPT = [
  'set -e',
  'if command -v cloud-init >/dev/null 2>&1; then cloud-init status --wait >/dev/null 2>&1 || true; fi',
  'log() { echo "[$(date +\'%Y-%m-%d %H:%M:%S\')] $*"; }',
  'if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then',
  '{',
  buildHostPackageLockScript(),
  buildHostPackageManagerScript(),
  buildHostDockerInstallScript(),
  '} >>/tmp/decabill-docker-install.log 2>&1',
  'fi',
  'systemctl enable --now docker >/dev/null 2>&1 || true',
  'for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 2; done',
  'docker info >/dev/null',
  'docker compose version >/dev/null',
  'echo DOCKER_READY',
].join('\n');

export function isDockerReadyOutput(stdout: string | undefined): boolean {
  return (stdout ?? '').includes('DOCKER_READY');
}

/** Error code of the resource listing when the host has no Docker (the console offers "Install Docker"). */
export const DOCKER_NOT_INSTALLED_CODE = 'DOCKER_NOT_INSTALLED';

/** Error code of the resource listing when Docker is installed but its daemon does not answer. */
export const DOCKER_NOT_RUNNING_CODE = 'DOCKER_NOT_RUNNING';

/** Shell reported the docker binary as missing (exit 127 / "command not found"). */
export function isDockerMissing(result: { code: number | null; stderr?: string }): boolean {
  return result.code === 127 || /docker: (command )?not found/i.test(result.stderr ?? '');
}
