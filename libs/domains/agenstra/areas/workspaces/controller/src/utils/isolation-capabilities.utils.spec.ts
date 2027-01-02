import { capabilities, preKvmCapabilities, preMicrovmCapabilities } from '../testing/isolation-services.testing';

import { normalizeIsolationCapabilities, summarizeIsolation } from './isolation-capabilities.utils';

describe('what an agent manager says about the isolation', () => {
  it('summarizes manager capabilities', () => {
    const summary = summarizeIsolation(capabilities());

    expect(summary).toEqual(
      expect.objectContaining({
        supported: true,
        recommendedLevel: 'sandboxed',
        availableLevels: ['sandboxed', 'standard'],
        revision: 'sha256:current',
        stale: false,
      }),
    );
  });

  it('treats agent managers without isolation support as standard-only', () => {
    const summary = summarizeIsolation(undefined);

    expect(summary.supported).toBe(false);
    expect(summary.recommendedLevel).toBe('standard');
    expect(summary.availableLevels).toEqual(['standard']);
    expect(summary.levels.sandboxed.state).toBe('unsupported');
    expect(summary.levels['sandboxed-kvm']).toEqual(
      expect.objectContaining({
        rank: 3,
        runtime: 'runsc-kvm',
        state: 'unsupported',
        reasonCode: 'E_MANAGER_UNSUPPORTED',
      }),
    );
  });

  it('fills levels unknown to older agent managers as unsupported', () => {
    const summary = summarizeIsolation(preKvmCapabilities());

    expect(summary.supported).toBe(true);
    expect(summary.recommendedLevel).toBe('sandboxed');
    expect(summary.levels.sandboxed.state).toBe('ready');
    expect(summary.levels['sandboxed-kvm']).toEqual({
      rank: 3,
      runtime: 'runsc-kvm',
      state: 'unsupported',
      reasonCode: 'E_MANAGER_UNSUPPORTED',
      reason: 'The agent manager of this workspace does not support the sandboxed-kvm isolation level yet',
    });
  });

  it('leaves complete capability records untouched', () => {
    const complete = capabilities();

    expect(normalizeIsolationCapabilities(complete)).toBe(complete);
  });

  it('reports a ready sandboxed-kvm level and recommends it', () => {
    const summary = summarizeIsolation(
      capabilities('ready', 'ready', 'sha256:current', '2026-10-15T20:00:00.000Z', 'ready'),
    );

    expect(summary.recommendedLevel).toBe('sandboxed-kvm');
    expect(summary.availableLevels).toEqual(['sandboxed-kvm', 'sandboxed', 'standard']);
  });

  it('fills microvm as unsupported for managers that predate it and keeps sandboxed-kvm recommended', () => {
    const summary = summarizeIsolation(preMicrovmCapabilities());

    expect(summary.recommendedLevel).toBe('sandboxed-kvm');
    expect(summary.levels.microvm).toEqual({
      rank: 4,
      runtime: 'runc',
      state: 'unsupported',
      reasonCode: 'E_MANAGER_UNSUPPORTED',
      reason: 'The agent manager of this workspace does not support the microvm isolation level yet',
    });
  });
});
