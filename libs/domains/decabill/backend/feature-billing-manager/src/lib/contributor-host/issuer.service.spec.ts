import { IssuerService } from './issuer.service';

describe('IssuerService', () => {
  const before = process.env.BILLING_ISSUER_NAME;
  const issuer = { country: 'DE' };
  const service = new IssuerService({ getConfig: () => issuer } as never);

  afterAll(() => {
    if (before === undefined) delete process.env.BILLING_ISSUER_NAME;
    else process.env.BILLING_ISSUER_NAME = before;
  });

  it.each([
    [' Acme GmbH ', 'Acme GmbH'],
    ['  ', null],
  ])('reads the company name "%s"', (value, expected) => {
    process.env.BILLING_ISSUER_NAME = value;

    expect(service.findIssuerName()).toBe(expected);
  });

  it.each([
    ['fr', 'FR'],
    ['', 'DE'],
  ])('reads the country "%s"', (country, expected) => {
    issuer.country = country;

    expect(service.getCountry()).toBe(expected);
  });

  it('has no name before one is set', () => {
    delete process.env.BILLING_ISSUER_NAME;

    expect(service.findIssuerName()).toBeNull();
  });
});
