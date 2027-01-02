import {
  buildComposeBridgeNetwork,
  buildComposeNamedVolumes,
  buildHealthyDependsOn,
  buildQueueRoleHealthcheck,
} from './compose-service.utils';

describe('compose-service.utils', () => {
  it('builds a healthy depends_on fragment for a compose service', () => {
    expect(buildHealthyDependsOn('postgres')).toBe(`      postgres:
        condition: service_healthy`);
  });

  it('emits named volumes without host binds', () => {
    expect(buildComposeNamedVolumes(['postgres_data', 'valkey_data'])).toBe(`volumes:
  postgres_data:
  valkey_data:`);
  });

  it('emits a private bridge network', () => {
    expect(buildComposeBridgeNetwork('agent-controller-network')).toBe(`networks:
  agent-controller-network:
    name: agent-controller-network
    driver: bridge`);
  });

  it('checks queue-only containers by process liveness instead of HTTP', () => {
    expect(buildQueueRoleHealthcheck()).toContain("test: ['CMD-SHELL', 'kill -0 1']");
    expect(buildQueueRoleHealthcheck()).not.toContain('curl');
  });
});
