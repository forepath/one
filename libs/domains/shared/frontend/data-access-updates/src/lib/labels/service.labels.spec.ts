import { serviceNameLabel, serviceRoleLabel, serviceStateLabel } from './service.labels';

describe('names of the services', () => {
  it('knows our services and makes other names readable', () => {
    expect(serviceNameLabel('agent-manager')).toBe('Agent manager');
    expect(serviceNameLabel('node-agents')).toBe('Node agents');
    expect(serviceNameLabel('mail_gateway')).toBe('Mail Gateway');
    expect(serviceRoleLabel('scheduler')).toBe('Scheduler');
    expect(serviceRoleLabel('edge-proxy')).toBe('Edge Proxy');
  });

  it('shows how serious each state is', () => {
    expect(serviceStateLabel('online').tone).toBe('success');
    expect(serviceStateLabel('limited').tone).toBe('warning');
    expect(serviceStateLabel('unreachable')).toMatchObject({ label: 'Not reachable', tone: 'danger' });
    expect(serviceStateLabel(undefined)).toMatchObject({ label: 'Unknown', tone: 'neutral' });
  });
});
