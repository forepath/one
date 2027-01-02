import { createTestPackage } from '../testing/packages.testing';

import { packageSignatureLabel, packageStateLabel } from './package.labels';

describe('labels of the packages', () => {
  it('tell what happens to a package', () => {
    const toneOf = (change: Parameters<typeof createTestPackage>[0]) => packageStateLabel(createTestPackage(change));

    expect(toneOf({})).toMatchObject({ tone: 'success', label: 'Active' });
    expect(toneOf({ needsConfirmation: true }).label).toBe('Runs unconfirmed');
    expect(toneOf({ state: 'waiting', needsConfirmation: true }).label).toBe('Waits for a confirmation');
    expect(toneOf({ state: 'waiting', isRestartNeeded: true }).tone).toBe('info');
    expect(toneOf({ state: 'failed' }).tone).toBe('danger');
  });

  it('tell who has signed a package, and warn about changed files', () => {
    const labelOf = (change: Parameters<typeof createTestPackage>[0]) =>
      packageSignatureLabel(createTestPackage(change));

    expect(labelOf({})).toContain('makers of this application');
    expect(labelOf({ isOfficial: false })).toContain('you trust');
    expect(labelOf({ signature: 'unknown' })).toContain('unknown key');
    expect(labelOf({ signature: 'unsigned' })).toBe('Not signed');
    expect(labelOf({ signature: 'changed' })).toContain('may have changed');
    expect(labelOf({ signature: null })).toBe('');
  });
});
