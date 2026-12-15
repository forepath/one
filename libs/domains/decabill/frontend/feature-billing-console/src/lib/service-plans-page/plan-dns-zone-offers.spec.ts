import type { DestroyRef } from '@angular/core';
import type { DnsPlanZoneOffer, DnsZone } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, Subject, throwError } from 'rxjs';

import { isPlanOfferableDnsZone, PlanDnsZoneOffers } from './plan-dns-zone-offers';

function zone(id: string, overrides: Partial<DnsZone> = {}): DnsZone {
  return {
    id,
    name: `${id}.example.com`,
    kind: 'platform',
    allowCustomerSubdomains: true,
    description: null,
    ...overrides,
  } as DnsZone;
}

const destroyRef = { onDestroy: () => () => undefined } as unknown as DestroyRef;

describe('PlanDnsZoneOffers', () => {
  let service: { listZones: jest.Mock; getPlanZoneOffers: jest.Mock };
  let offers: PlanDnsZoneOffers;

  beforeEach(() => {
    service = {
      listZones: jest
        .fn()
        .mockReturnValue(
          of([zone('a'), zone('b'), zone('c', { allowCustomerSubdomains: false }), zone('d', { kind: 'customer' })]),
        ),
      getPlanZoneOffers: jest.fn().mockReturnValue(of([] as DnsPlanZoneOffer[])),
    };
    offers = new PlanDnsZoneOffers(service as never, destroyRef);
  });

  it('offers only platform zones that allow customer subdomains', () => {
    expect(isPlanOfferableDnsZone(zone('a'))).toBe(true);
    expect(isPlanOfferableDnsZone(zone('c', { allowCustomerSubdomains: false }))).toBe(false);
    expect(isPlanOfferableDnsZone(zone('d', { kind: 'customer' }))).toBe(false);

    offers.load('create');

    expect(service.listZones).toHaveBeenCalledWith({ kind: 'platform' });
    expect(service.getPlanZoneOffers).not.toHaveBeenCalled();
    expect(offers.zones().map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('selects zones with the generated label by default and lists them in zone order', () => {
    offers.load('create');
    offers.toggle('create', 'b', true);
    offers.toggle('create', 'a', true);
    offers.setLabelMode('create', 'a', 'custom');

    expect(offers.offers('create')).toEqual([
      { zoneId: 'a', labelMode: 'custom' },
      { zoneId: 'b', labelMode: 'generated' },
    ]);

    offers.toggle('create', 'a', false);
    offers.setLabelMode('create', 'a', 'custom_or_generated');

    expect(offers.offers('create')).toEqual([{ zoneId: 'b', labelMode: 'generated' }]);
  });

  it('loads the offers of the edited plan and reports changes only', () => {
    service.getPlanZoneOffers.mockReturnValue(
      of([
        { zoneId: 'a', labelMode: 'custom' },
        { zoneId: 'c', labelMode: 'generated' },
      ]),
    );

    offers.load('edit', 'plan-1');

    expect(service.getPlanZoneOffers).toHaveBeenCalledWith('plan-1');
    // Zone c no longer allows customer subdomains: not shown.
    expect(offers.offers('edit')).toEqual([{ zoneId: 'a', labelMode: 'custom' }]);
    expect(offers.editChanges()).toBeNull();

    offers.setLabelMode('edit', 'a', 'generated');

    expect(offers.editChanges()).toEqual([{ zoneId: 'a', labelMode: 'generated' }]);

    offers.setLabelMode('edit', 'a', 'custom');

    expect(offers.editChanges()).toBeNull();

    offers.toggle('edit', 'a', false);

    expect(offers.editChanges()).toEqual([]);
  });

  it('never reports edit changes when the offers did not load, and hides the section', () => {
    service.getPlanZoneOffers.mockReturnValue(throwError(() => new Error('down')));

    offers.load('edit', 'plan-1');
    offers.toggle('edit', 'a', true);

    expect(offers.zones()).toEqual([]);
    expect(offers.editChanges()).toBeNull();
  });

  it('ignores the answer of an earlier load', () => {
    const late = new Subject<DnsPlanZoneOffer[]>();

    service.getPlanZoneOffers.mockReturnValueOnce(late);
    offers.load('edit', 'plan-1');
    offers.load('edit', 'plan-2');
    late.next([{ zoneId: 'b', labelMode: 'custom' }]);
    late.complete();

    expect(offers.offers('edit')).toEqual([]);
    expect(offers.editChanges()).toBeNull();
  });

  it('reset clears the selection and the loaded edit state', () => {
    service.getPlanZoneOffers.mockReturnValue(of([{ zoneId: 'a', labelMode: 'custom' }]));
    offers.load('edit', 'plan-1');
    offers.reset('edit');
    offers.toggle('edit', 'b', true);

    expect(offers.editChanges()).toBeNull();
  });
});
