import { BadRequestException } from '@nestjs/common';

import { checkDnsRecordId } from './dns-record-id.utils';

describe('checkDnsRecordId', () => {
  it('accepts opaque ids', () => {
    expect(checkDnsRecordId('0123_abc-DEF')).toBe('0123_abc-DEF');
  });

  it.each(['', '../zones', 'a/b', 'a?b', 'a b', 'x'.repeat(129)])('refuses "%s"', (value) => {
    expect(() => checkDnsRecordId(value)).toThrow(BadRequestException);
  });
});
