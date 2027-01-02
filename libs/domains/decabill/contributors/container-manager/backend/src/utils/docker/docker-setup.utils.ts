export function isDockerReadyOutput(stdout: string | undefined): boolean {
  return (stdout ?? '').includes('DOCKER_READY');
}

/** Shell reported the docker binary as missing (exit 127 / "command not found"). */
export function isDockerMissing(result: { code: number | null; stderr?: string }): boolean {
  return result.code === 127 || /docker: (command )?not found/i.test(result.stderr ?? '');
}
