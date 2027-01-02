import { defineContributor } from '@forepath/shared/backend/util-contributors';

import {
  accountingCountry,
  collectionProvider,
  integratedStack,
  paymentProcessor,
  postalProvider,
  scriptModule,
  shipmentCarrier,
} from './integration.contributions';

describe('contributions for payments, letters, claims, parcels, countries and servers', () => {
  const acme = defineContributor({ key: 'acme', displayName: 'Acme', family: 'provider', apiVersion: 1 });
  const typed = (type?: string): never => ({ getType: () => type }) as never;

  it.each([paymentProcessor, postalProvider])('$id has the key of the contributor as its type', (type) => {
    expect(type.validate?.(typed('acme'), acme)).toBeNull();
    expect(type.validate?.(typed('other'), acme)).toBe('its type "other" is not "acme"');
    expect(type.validate?.({} as never, acme)).toBe('its type "undefined" is not "acme"');
  });

  it('lets a collection provider keep the type that cases store', () => {
    expect(collectionProvider.validate?.(typed('manual'), acme)).toBeNull();
    expect(collectionProvider.validate?.(typed(), acme)).toBe('it has no type');
  });

  it.each([integratedStack, scriptModule])('$id has the key of the contributor', (type) => {
    expect(type.validate?.({ key: 'acme' } as never, acme)).toBeNull();
    expect(type.validate?.({ key: 'other' } as never, acme)).toBe('its key is "other" and not "acme"');
  });

  it.each([
    [{}, null],
    [{ code: 'Acme' }, 'the code "Acme" is not allowed'],
    [{ code: 'other' }, 'the code "other" is not allowed'],
    [{ label: '' }, 'it has no name'],
    [{ trackingUrl: 'http://acme.example/{number}' }, 'the tracking address needs https and the part {number}'],
    [{ trackingUrl: 'https://acme.example/' }, 'the tracking address needs https and the part {number}'],
  ])('checks a delivery service with %j', (change, problem) => {
    const carrier = { code: 'acme', label: 'Acme', trackingUrl: 'https://acme.example/{number}', ...change };

    expect(shipmentCarrier.validate?.(carrier, acme) ?? null).toBe(problem);
  });

  it('needs every chart of accounts that a country names', () => {
    const country = (...keys: string[]): never =>
      ({ profile: { defaultTemplate: 'A', templates: ['A', 'B'] }, templates: keys.map((key) => ({ key })) }) as never;

    expect(accountingCountry.validate?.(country('A', 'B'), acme)).toBeNull();
    expect(accountingCountry.validate?.(country('A'), acme)).toBe('the chart of accounts "B" is missing');
  });
});
