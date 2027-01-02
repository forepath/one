import { NotFoundException } from '@nestjs/common';

import { capabilities, preKvmCapabilities, IsolationServicesFixture } from '../testing/isolation-services.testing';
import { summarizeIsolation } from '../utils/isolation-capabilities.utils';

describe('IsolationSummariesService', () => {
  let fixture: IsolationServicesFixture;

  beforeEach(() => {
    fixture = new IsolationServicesFixture();
  });

  it('normalizes stale snapshots recorded before the level existed', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      capabilities: preKvmCapabilities('sha256:old'),
    };

    const summary = await fixture.summaries.summarize('client-1', undefined);

    expect(summary?.levels['sandboxed-kvm'].reasonCode).toBe('E_MANAGER_UNSUPPORTED');
  });

  it('uses config capabilities for workspace responses and records them', async () => {
    const summary = await fixture.summaries.summarize('client-1', { isolation: capabilities() });

    expect(summary?.recommendedLevel).toBe('sandboxed');
    await new Promise((resolve) => setImmediate(resolve));
    expect(fixture.queryBuilder.insert).toHaveBeenCalled();
  });

  it('falls back to the stale snapshot when the manager config is unavailable', async () => {
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      capabilities: capabilities('ready', 'ready', 'sha256:old'),
    };

    const summary = await fixture.summaries.summarize('client-1', undefined);

    expect(summary).toEqual(expect.objectContaining({ stale: true, revision: 'sha256:old' }));
  });

  it('returns the live summary and falls back to the snapshot', async () => {
    await expect(fixture.summaries.getSummary('client-1')).resolves.toEqual(expect.objectContaining({ stale: false }));

    fixture.host.getIsolation.mockRejectedValue(new Error('unreachable'));
    fixture.snapshotRow = {
      clientId: 'client-1',
      revision: 'sha256:old',
      capabilities: capabilities('ready', 'unsupported', 'sha256:old'),
    };

    await expect(fixture.summaries.getSummary('client-1')).resolves.toEqual(
      expect.objectContaining({ stale: true, recommendedLevel: 'standard' }),
    );
  });

  it('re-probes on demand and reports legacy managers as unsupported', async () => {
    await expect(fixture.summaries.probe('client-1')).resolves.toEqual(expect.objectContaining({ supported: true }));

    fixture.host.probeIsolation.mockRejectedValue(new NotFoundException('Cannot POST /api/isolation/probe'));

    await expect(fixture.summaries.probe('client-1')).resolves.toEqual(expect.objectContaining({ supported: false }));
  });

  it('reports legacy managers without microvm', () => {
    fixture.host.getIsolation.mockResolvedValue(null);

    expect(summarizeIsolation(null).levels.microvm).toEqual(
      expect.objectContaining({ state: 'unsupported', reasonCode: 'E_MANAGER_UNSUPPORTED' }),
    );
  });

  it('refreshes in the background job and picks the least recently checked hosts', async () => {
    await fixture.summaries.refresh('client-1');
    expect(fixture.publisher.publish).toHaveBeenCalled();
    expect(fixture.queryBuilder['orUpdate']).toHaveBeenCalledWith(['checked_at'], ['client_id']);

    fixture.host.getIsolation.mockRejectedValue(new Error('unreachable'));
    fixture.queryBuilder['orUpdate'].mockClear();
    await fixture.summaries.refresh('client-2');
    expect(fixture.queryBuilder['orUpdate']).toHaveBeenCalledWith(['checked_at'], ['client_id']);

    fixture.snapshots.find.mockResolvedValue([
      { clientId: 'client-1', checkedAt: new Date(2000) },
      { clientId: 'client-3', checkedAt: new Date(1000) },
    ]);

    await expect(fixture.summaries.listIdsDue(2)).resolves.toEqual(['client-2', 'client-3']);
    await expect(fixture.summaries.listIdsDue(0)).resolves.toEqual([]);
  });
});
