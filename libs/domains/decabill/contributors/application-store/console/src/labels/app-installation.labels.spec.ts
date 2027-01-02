import { installation } from '../testing/application-store.testing';

import { installationReason, installationState, openVolumesText } from './app-installation.labels';

describe('installation labels', () => {
  it('names the servers that could not be searched for earlier data', () => {
    const text = (uncheckedServers: string[]) =>
      installationReason(
        installation({
          statusCode: 'waiting_volumes',
          statusMessage: null,
          swarm: { id: 's', name: null, stackId: null, openVolumes: 1, uncheckedServers },
        }),
      )?.text;

    expect(text(['web-2', 'web-3'])).toContain('web-2, web-3 could not be searched');
    expect(text([])).toBe('Waits for your decision about a volume.');
  });

  it('counts open volumes', () => {
    const open = (openVolumes: number) =>
      openVolumesText({ swarm: { id: 's', name: null, stackId: null, openVolumes, uncheckedServers: [] } });

    expect(open(0)).toBeNull();
    expect(open(1)).toBe('Decide about a volume');
    expect(open(3)).toContain('3');
  });

  it('marks what is still going on', () => {
    expect(installationState({ status: 'running' })).toEqual({ label: 'Running', tone: 'success' });
    expect(installationState({ status: 'installing' })).toMatchObject({ tone: 'info', icon: 'hourglass-split' });
    expect(installationState({ status: 'waiting' }).icon).toBe('pause-circle');
    expect(installationState({ status: 'failed' }).tone).toBe('danger');
  });
});
