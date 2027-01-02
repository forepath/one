import type { Request } from 'express';

import { readSettingRequest } from './setting-request.utils';

describe('readSettingRequest', () => {
  const read = (query: Request['query']) => readSettingRequest({ params: { settingKey: 'SMTP_HOST' }, query });

  it('reads the setting and its target', () => {
    expect(read({ level: 'tenant', viewTenantId: 'acme' })).toEqual([
      'SMTP_HOST',
      { level: 'tenant', viewTenantId: 'acme' },
    ]);
  });

  it('leaves out what the check of the input refuses later', () => {
    expect(read({ level: 'all', viewTenantId: ['a', 'b'] })).toEqual(['SMTP_HOST', {}]);
  });
});
