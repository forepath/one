/**
 * Makes sure Docker and the compose plugin run on a host (pure; exported for tests). Waits for cloud-init first, so it
 * never races the installs of integrated stacks (their cloud-init installs Docker itself), then installs Docker with the
 * same convenience script the stacks use when it is missing. Prints `DOCKER_READY` on success.
 */
export const DOCKER_ENSURE_SCRIPT = [
  'set -e',
  'export DEBIAN_FRONTEND=noninteractive',
  'if command -v cloud-init >/dev/null 2>&1; then cloud-init status --wait >/dev/null 2>&1 || true; fi',
  'if ! command -v docker >/dev/null 2>&1; then',
  '  if command -v apt-get >/dev/null 2>&1; then apt-get update -qq && apt-get install -y -qq ca-certificates curl >/dev/null; fi',
  '  curl -fsSL https://get.docker.com -o /tmp/get-docker.sh',
  '  sh /tmp/get-docker.sh >/tmp/decabill-docker-install.log 2>&1',
  '  rm -f /tmp/get-docker.sh',
  'fi',
  'if ! docker compose version >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then',
  '  apt-get install -y -qq docker-compose-plugin >/dev/null',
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
