import { alreadyManaged, domainLimitReached, readOnlyDomain } from './dns-errors.utils';

describe('errors of domains', () => {
  it('have a code that the console translates', () => {
    expect([readOnlyDomain(), alreadyManaged(), domainLimitReached(3)].map((error) => error.getResponse())).toEqual([
      expect.objectContaining({ statusCode: 403, code: 'DNS_DOMAIN_READ_ONLY' }),
      expect.objectContaining({ statusCode: 409, code: 'DNS_DOMAIN_ALREADY_MANAGED' }),
      expect.objectContaining({ statusCode: 400, code: 'DNS_DOMAIN_LIMIT_REACHED', limit: 3 }),
    ]);
  });
});
