/**
 * Shared Docker Compose layout fragments used by provisioned product stacks.
 */
export interface ScriptComposeServiceParams {
  containerName: string;
  network: string;
}

export function buildHealthyDependsOn(serviceName: string): string {
  return `      ${serviceName}:
        condition: service_healthy`;
}

export function buildComposeNamedVolumes(names: string[]): string {
  return `volumes:
${names.map((name) => `  ${name}:`).join('\n')}`;
}

export function buildComposeBridgeNetwork(name: string): string {
  return `networks:
  ${name}:
    name: ${name}
    driver: bridge`;
}

/**
 * Healthcheck of queue-only containers (worker, scheduler) that run the API image: they serve no HTTP, so the image's
 * `curl /api/health` check would always report them unhealthy. Checks that the main process is alive instead.
 */
export function buildQueueRoleHealthcheck(): string {
  return `    healthcheck:
      test: ['CMD-SHELL', 'kill -0 1']
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s`;
}
