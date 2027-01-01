import type { AccountCheck, AccountStandingStep } from '@forepath/decabill/frontend/data-access-billing-console';

import { accountStandingView } from './account-standing';

const view = (step: AccountStandingStep, ...checks: AccountCheck[]) => accountStandingView({ step, checks });

describe('accountStandingView', () => {
  it('fills the gauge from action needed to very good', () => {
    const steps = (['action_needed', 'needs_attention', 'good', 'very_good'] as const).map((step) => view(step));

    expect(steps.map((entry) => entry.step)).toEqual([1, 2, 3, 4]);
    expect(steps.map((entry) => entry.tone)).toEqual(['danger', 'warning', 'success', 'success']);
  });

  it('counts the worst state in the summary', () => {
    const missing: AccountCheck = { id: 'delivery_address', state: 'recommended', reason: 'missing' };
    const off: AccountCheck = { id: 'auto_payment', state: 'recommended', reason: 'off' };
    const profile: AccountCheck = { id: 'billing_profile', state: 'attention', reason: 'incomplete' };
    const invoices: AccountCheck = { id: 'invoices', state: 'action', reason: 'reminded', count: 2 };

    expect(view('good', missing, off).summary).toBe('2 recommendations');
    expect(view('good', missing).summary).toBe('1 recommendation');
    expect(view('needs_attention', profile, missing).summary).toBe('1 item to check');
    expect(view('action_needed', invoices, profile).summary).toBe('1 item needs your action');
  });

  it('asks for nothing while a VAT ID is being checked', () => {
    const { summary, rows } = view('good', { id: 'vat_id', state: 'recommended', reason: 'pending' });

    expect(summary).toBe('Nothing to do');
    expect(rows[0].reason).toBe('Being checked');
  });

  it('keeps the order of the server and leads to where each check is changed', () => {
    const { rows } = view(
      'action_needed',
      { id: 'auto_payment', state: 'action', reason: 'not_collected', count: 1 },
      { id: 'invoices', state: 'attention', reason: 'overdue', count: 3 },
      { id: 'auto_payment', state: 'attention', reason: 'no_payment_method' },
      { id: 'two_factor', state: 'ok' },
    );

    expect(rows.map(({ link, queryParams }) => [link, queryParams])).toEqual([
      ['/invoices', null],
      ['/invoices', null],
      ['/orders/subscriptions', { profile: 'true' }],
      ['/settings/security', null],
    ]);
    expect(rows.map((row) => row.title)).toEqual([
      'Auto-billing: 1 not collected',
      'Invoices: 3 overdue',
      'Auto-billing: No payment method',
      'Two-factor authentication',
    ]);
  });
});
