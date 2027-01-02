import { ConflictException } from '@nestjs/common';

import { toDnsHttpException } from './dns-errors.utils';
import { DnsProviderError } from './dns-provider.interface';

describe('toDnsHttpException', () => {
  it('keeps errors that are already meant for the caller', () => {
    const conflict = new ConflictException('exists');

    expect(toDnsHttpException(conflict)).toBe(conflict);
  });

  it('explains what the provider refused', () => {
    const refused = toDnsHttpException(new DnsProviderError('Zone exists', false));

    expect([refused.getStatus(), refused.message]).toEqual([400, 'Zone exists']);
  });

  it('hides details of everything else', () => {
    expect(toDnsHttpException(new DnsProviderError('limit 5/5', true)).getStatus()).toBe(503);

    const unknown = toDnsHttpException(new Error('token abc'));

    expect(unknown.getStatus()).toBe(502);
    expect(unknown.message).not.toContain('abc');
  });
});
