import { accountStanding, type AccountStandingFacts } from './account-standing.rules';

const now = new Date('2026-12-31T12:00:00Z');
const profile = (extra: object = {}) =>
  ({
    customerType: 'private',
    autoBillingEnabled: true,
    defaultPaymentMethodExternalId: 'pm',
    stripeCustomerId: 'cus',
    ...extra,
  }) as never;
const account = (extra: object = {}) =>
  ({
    externalProvider: null,
    twoFactorEnabled: true,
    totpEnabled: true,
    webauthnCredentialCount: 0,
    emailConfirmedAt: now,
    ...extra,
  }) as never;
const invoice = (extra: object = {}) =>
  ({ status: 'issued', balanceDue: '10.0000', dueDate: '2027-01-10', autoPaymentStatus: 'idle', ...extra }) as never;
const facts = (extra: Partial<AccountStandingFacts> = {}): AccountStandingFacts => ({
  now,
  profile: profile(),
  profileComplete: true,
  hasDeliveryAddress: true,
  account: account(),
  unusedBackupCodes: 5,
  openInvoices: [],
  supportsAutoPayment: true,
  ...extra,
});
const check = (id: string, extra: Partial<AccountStandingFacts>) =>
  accountStanding(facts(extra)).checks.find((entry) => entry.id === id);

describe('accountStanding', () => {
  it('is very good for a new customer with everything in order, without any history', () => {
    const { step, checks } = accountStanding(facts());

    expect(step).toBe('very_good');
    expect(checks.map((entry) => entry.state)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
  });

  it.each<[string, Partial<AccountStandingFacts>, string, string | undefined, number | undefined]>([
    ['billing_profile', { profile: null, profileComplete: false }, 'attention', 'incomplete', undefined],
    ['delivery_address', { hasDeliveryAddress: false }, 'recommended', 'missing', undefined],
    [
      'two_factor',
      { account: account({ twoFactorEnabled: false, totpEnabled: false }) },
      'attention',
      'off',
      undefined,
    ],
    ['two_factor', { account: account({ totpEnabled: false }) }, 'recommended', 'email_codes_only', undefined],
    [
      'two_factor',
      { account: account({ totpEnabled: false, webauthnCredentialCount: 1 }) },
      'ok',
      undefined,
      undefined,
    ],
    ['two_factor', { unusedBackupCodes: 0 }, 'recommended', 'no_backup_codes', undefined],
    ['email', { account: account({ emailConfirmedAt: null }) }, 'attention', 'unconfirmed', undefined],
    ['vat_id', { profile: vat('valid') }, 'ok', undefined, undefined],
    ['vat_id', { profile: vat('invalid') }, 'attention', 'invalid', undefined],
    ['vat_id', { profile: vat('pending') }, 'recommended', 'pending', undefined],
    ['vat_id', { profile: vat('unavailable') }, 'recommended', 'pending', undefined],
    ['invoices', { openInvoices: [invoice(), invoice({ dueDate: '2026-12-31' })] }, 'ok', undefined, undefined],
    ['invoices', { openInvoices: [invoice({ dueDate: '2026-12-30' }), invoice()] }, 'attention', 'overdue', 1],
    ['invoices', { openInvoices: [invoice({ status: 'overdue', balanceDue: '0.0000' })] }, 'ok', undefined, undefined],
    ['invoices', { openInvoices: [dunned('active', 0)] }, 'attention', 'overdue', 1],
    ['invoices', { openInvoices: [dunned('active', 1), dunned('paused', 2)] }, 'action', 'reminded', 2],
    ['invoices', { openInvoices: [dunned('in_collection', 3), dunned('active', 1)] }, 'action', 'in_collection', 1],
    ['invoices', { openInvoices: [dunned('closed', 3)] }, 'attention', 'overdue', 1],
    ['auto_payment', { profile: profile({ autoBillingEnabled: false }) }, 'recommended', 'off', undefined],
    ['auto_payment', { profile: profile({ stripeCustomerId: null }) }, 'attention', 'no_payment_method', undefined],
    ['auto_payment', { openInvoices: [invoice({ autoPaymentStatus: 'exhausted' })] }, 'action', 'not_collected', 1],
  ])('%s: %j', (id, extra, state, reason, count) => {
    expect(check(id, extra)).toEqual({ id, state, ...(reason && { reason }), ...(count && { count }) });
  });

  it('leaves out what does not apply', () => {
    const external = {
      account: account({ externalProvider: 'oidc', twoFactorEnabled: false, emailConfirmedAt: null }),
    };

    expect(check('two_factor', external)).toBeUndefined();
    expect(check('email', external)).toBeUndefined();
    expect(check('vat_id', { profile: profile({ customerType: 'business' }) })).toBeUndefined();
    expect(check('auto_payment', { supportsAutoPayment: false })).toBeUndefined();
    expect(check('auto_payment', { profileComplete: false })).toBeUndefined();
  });

  it('takes the worst state as the step and lists the worst first', () => {
    expect(accountStanding(facts({ hasDeliveryAddress: false })).step).toBe('good');
    expect(accountStanding(facts({ hasDeliveryAddress: false, profileComplete: false })).step).toBe('needs_attention');

    const { step, checks } = accountStanding(
      facts({
        hasDeliveryAddress: false,
        account: account({ emailConfirmedAt: null }),
        openInvoices: [dunned('active', 1)],
      }),
    );

    expect(step).toBe('action_needed');
    expect(checks.slice(0, 3).map((entry) => entry.id)).toEqual(['invoices', 'email', 'delivery_address']);
  });
});

function vat(status: string) {
  return profile({ customerType: 'business', vatId: 'DE123456789', vatIdValidationStatus: status });
}

function dunned(dunningStatus: string, dunningLevel: number) {
  return invoice({ status: 'overdue', dueDate: '2026-12-01', dunningStatus, dunningLevel });
}
