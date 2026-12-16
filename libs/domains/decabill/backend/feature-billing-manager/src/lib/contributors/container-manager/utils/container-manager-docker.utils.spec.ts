import { DOCKER_ENSURE_SCRIPT, isDockerMissing, isDockerReadyOutput } from './container-manager-docker.utils';

describe('container manager docker setup', () => {
  it('waits for cloud-init before probing and installs only when docker is missing', () => {
    const lines = DOCKER_ENSURE_SCRIPT.split('\n');

    expect(lines.findIndex((line) => line.includes('cloud-init status --wait'))).toBeLessThan(
      lines.findIndex((line) => line.includes('command -v docker')),
    );
    expect(DOCKER_ENSURE_SCRIPT).toContain(
      'if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then',
    );
    // apt images: Docker's convenience script; Enterprise Linux: the Docker CE repository.
    expect(DOCKER_ENSURE_SCRIPT).toContain('https://get.docker.com');
    expect(DOCKER_ENSURE_SCRIPT).toContain('https://download.docker.com/linux/centos/docker-ce.repo');
    expect(DOCKER_ENSURE_SCRIPT).toContain('HOST_PKG=dnf');
    expect(DOCKER_ENSURE_SCRIPT).toContain('docker compose version');
    expect(lines.at(-1)).toBe('echo DOCKER_READY');
  });

  it('recognizes a missing docker binary and a successful setup', () => {
    expect(isDockerMissing({ code: 127, stderr: '' })).toBe(true);
    expect(isDockerMissing({ code: 1, stderr: 'sh: 1: docker: not found' })).toBe(true);
    expect(isDockerMissing({ code: 1, stderr: 'permission denied' })).toBe(false);
    expect(isDockerReadyOutput('...\nDOCKER_READY\n')).toBe(true);
    expect(isDockerReadyOutput('')).toBe(false);
  });
});
