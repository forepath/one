import { domainOperationTone, domainStatusTone } from './domain-tones.utils';

describe('tones', () => {
  it('warn when a domain is in danger', () => {
    expect((['active', 'pending', 'expired', 'transferring_out', 'ended'] as const).map(domainStatusTone)).toEqual([
      'success',
      'info',
      'danger',
      'warning',
      'neutral',
    ]);
  });

  it('show how an order went', () => {
    expect((['succeeded', 'failed', 'unclear', 'waiting'] as const).map(domainOperationTone)).toEqual([
      'success',
      'danger',
      'warning',
      'info',
    ]);
  });
});
