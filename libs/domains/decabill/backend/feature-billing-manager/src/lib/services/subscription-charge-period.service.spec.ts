import { SubscriptionChargePeriodService } from './subscription-charge-period.service';

describe('SubscriptionChargePeriodService', () => {
  const at = (day: string) => new Date(`${day}T10:00:00`);
  const setup = (
    state: { chargedUntil?: string; billed?: boolean; invoice?: boolean; items?: unknown[]; waiting?: unknown[] } = {},
  ) =>
    new SubscriptionChargePeriodService(
      { findLatestBySubscription: jest.fn().mockResolvedValue(state.invoice ? { id: 'inv-1' } : null) } as never,
      { findBySubscription: jest.fn().mockResolvedValue(state.items ?? []) } as never,
      {
        findChargedUntil: jest.fn().mockResolvedValue(state.chargedUntil ? at(state.chargedUntil) : null),
        hasBilledPeriodCharge: jest.fn().mockResolvedValue(state.billed === true),
        findUnbilledPeriodCharges: jest.fn().mockResolvedValue(state.waiting ?? []),
      } as never,
    );
  const plan = (billInAdvance: boolean, billingIntervalType = 'month') =>
    ({ billingIntervalType, billingIntervalValue: 1, billInAdvance }) as never;
  const subscription = (extra = {}) =>
    ({
      id: 'sub-1',
      createdAt: at('2026-12-25'),
      currentPeriodStart: at('2027-01-01'),
      currentPeriodEnd: at('2027-02-01'),
      ...extra,
    }) as never;

  it('starts where the last charge ended, else with the subscription', async () => {
    expect(await setup({ chargedUntil: '2027-01-01' }).nextChargeStart(subscription())).toEqual(at('2027-01-01'));
    expect(await setup().nextChargeStart(subscription())).toEqual(at('2026-12-25'));
    expect(await setup().nextChargeStart(subscription({ confirmationDecidedAt: at('2027-01-05') }))).toEqual(
      at('2027-01-05'),
    );
  });

  it('charges exactly the given time', async () => {
    const charge = await setup().resolveChargePeriod(
      subscription(),
      plan(false),
      31,
      { from: at('2026-12-25'), until: at('2027-02-01') },
      at('2027-02-15'),
    );

    expect(charge?.baseAmount).toBeCloseTo(38, 5);
    expect(charge?.periods).toHaveLength(2);
    expect(charge?.periodStart).toEqual(at('2026-12-25'));
    expect(charge?.periodEnd).toEqual(at('2027-02-01'));
  });

  it('never charges before the subscription started or after it ended', async () => {
    const charge = await setup().resolveChargePeriod(
      subscription({ cancelEffectiveAt: at('2027-01-11') }),
      plan(true),
      31,
      { from: at('2026-12-01'), until: at('2027-02-01') },
      at('2027-02-15'),
    );

    expect(charge?.baseAmount).toBeCloseTo(17, 5);
    // Printed on the invoice.
    expect(charge?.periodStart).toEqual(at('2026-12-25'));
    expect(charge?.periodEnd).toEqual(at('2027-01-11'));
  });

  it('charges coming time only in advance', async () => {
    const span = { from: at('2027-01-01'), until: at('2027-02-01') };

    expect(
      (await setup().resolveChargePeriod(subscription(), plan(true), 31, span, at('2027-01-11')))?.baseAmount,
    ).toBe(31);
    expect(
      (await setup().resolveChargePeriod(subscription(), plan(false), 31, span, at('2027-01-11')))?.baseAmount,
    ).toBeCloseTo(10, 5);
  });

  it('charges nothing without time', async () => {
    expect(
      await setup({ chargedUntil: '2027-02-01' }).resolveChargePeriod(
        subscription(),
        plan(false),
        31,
        { until: at('2027-02-01') },
        at('2027-02-15'),
      ),
    ).toBeNull();
  });

  it('withdrawn: only from the delivery on, nothing without one', async () => {
    const withdrawn = subscription({ withdrawnAt: at('2027-01-11') });
    const span = { from: at('2027-01-01'), until: at('2027-01-11') };
    const delivered = [{ provisioningStatus: 'active', createdAt: at('2027-01-06'), provisionedAt: at('2027-01-06') }];

    expect(
      (await setup({ items: delivered }).resolveChargePeriod(withdrawn, plan(false), 31, span, at('2027-01-15')))
        ?.baseAmount,
    ).toBeCloseTo(5, 5);
    expect(
      await setup({ items: [{ provisioningStatus: 'pending' }] }).resolveChargePeriod(
        withdrawn,
        plan(false),
        31,
        span,
        at('2027-01-15'),
      ),
    ).toBeNull();
  });

  it('charges one-time plans in full exactly once', async () => {
    const once = plan(true, 'once');
    const span = { until: at('2026-12-25') };

    expect((await setup().resolveChargePeriod(subscription(), once, 499, span))?.baseAmount).toBe(499);
    expect(await setup({ billed: true }).resolveChargePeriod(subscription(), once, 499, span)).toBeNull();
    expect(await setup({ invoice: true }).resolveChargePeriod(subscription(), once, 499, span)).toBeNull();
    expect(
      await setup({ items: [{ provisioningStatus: 'pending' }] }).resolveChargePeriod(
        subscription({ withdrawnAt: at('2026-12-26') }),
        once,
        499,
        span,
      ),
    ).toBeNull();
  });

  describe('price change', () => {
    const waiting = [{ billFrom: at('2026-12-25'), billUntil: at('2027-01-01') }];

    it('corrects the used time while the period is not invoiced, including earlier periods', async () => {
      const inJanuary = await setup({ chargedUntil: '2027-01-01' }).priceChange(
        subscription(),
        plan(false),
        31,
        at('2027-01-11'),
      );
      const withDecember = await setup({ waiting }).priceChange(subscription(), plan(false), 31, at('2027-01-11'));

      expect(inJanuary).toMatchObject({ periodInvoiced: false, adjustmentNet: expect.closeTo(-10, 5) });
      expect(withDecember.adjustmentNet).toBeCloseTo(-17, 5);
    });

    it('changes only the rest of a period that is invoiced already', async () => {
      expect(await setup().priceChange(subscription(), plan(true), -31, at('2027-01-11'))).toMatchObject({
        periodInvoiced: true,
        adjustmentNet: expect.closeTo(-21, 5),
      });
    });

    it('never changes the price of a one-time plan', async () => {
      const once = plan(true, 'once');

      expect((await setup().priceChange(subscription(), once, 10, at('2027-01-11'))).adjustmentNet).toBe(0);
      expect((await setup({ waiting }).priceChange(subscription(), once, 10, at('2027-01-11'))).adjustmentNet).toBe(
        -10,
      );
    });
  });
});

describe('SubscriptionChargePeriodService with a first rate', () => {
  const at = (day: string) => new Date(`${day}T10:00:00`);
  const plan = { billingIntervalType: 'month', billingIntervalValue: 1, billInAdvance: true } as never;
  const subscription = { id: 'sub-1', createdAt: at('2027-01-01'), currentPeriodEnd: at('2027-02-01') } as never;
  const rate = { periodNet: 10, from: at('2027-01-01'), until: at('2027-02-01') };
  const service = (waiting: unknown[] = []) =>
    new SubscriptionChargePeriodService(
      {} as never,
      {} as never,
      { findUnbilledPeriodCharges: jest.fn().mockResolvedValue(waiting) } as never,
    );

  it('charges the first interval at its own price, later ones at the regular price', async () => {
    const charge = async (from: string, until: string) =>
      (
        await service().resolveChargePeriod(
          { ...(subscription as object), currentPeriodEnd: at(until) } as never,
          plan,
          31,
          { from: at(from), until: at(until) },
          at('2027-06-01'),
          [{ regularNet: 31, rate }],
        )
      )?.baseAmount;

    expect(await charge('2027-01-01', '2027-02-01')).toBeCloseTo(10, 6);
    expect(await charge('2027-02-01', '2027-03-01')).toBeCloseTo(31, 6);
    expect(await charge('2027-01-01', '2027-03-01')).toBeCloseTo(41, 6);
  });

  it('does not correct the first interval when only the regular price changed', async () => {
    expect(
      (await service().priceChange(subscription, plan, 5, at('2027-01-11'), { fixed: rate })).adjustmentNet,
    ).toBeCloseTo(0, 6);
    expect((await service().priceChange(subscription, plan, 5, at('2027-01-11'))).adjustmentNet).toBeCloseTo(
      (5 * 21) / 31,
      6,
    );
  });

  it('credits a removed add-on at its first rate and charges the used time at it', async () => {
    const removed = { removed: [{ regularNet: 31, rate }] };
    const waiting = [{ billFrom: at('2027-01-01'), billUntil: at('2027-02-01') }];
    const change = async (positions: unknown[]) =>
      (await service(positions).priceChange(subscription, plan, -31, at('2027-01-11'), removed)).adjustmentNet;

    expect(await change([])).toBeCloseTo((-10 * 21) / 31, 6);
    expect(await change(waiting)).toBeCloseTo((10 * 10) / 31, 6);
  });
});
