import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { DOMAIN_EVENTS } from './domain-manager.events';

const DATA = {
  domainId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01',
  name: 'example.org',
  subscriptionId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a02',
  itemId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a03',
  providerId: 'opensrs',
  action: 'register',
  status: 'active',
  expiresAt: null,
  errorCode: null,
};
const PARAMS = ['subscriptionId', 'itemId', 'domainId', 'name', 'action', 'expiresAt'];
const PROBLEM = `domain.problem:${DATA.domainId}`;

describe('events of the Domain add-on', () => {
  it('keep their names, severities and emails', () => {
    expect(DOMAIN_EVENTS.map(({ type, notice, email }) => [type, notice?.severity, email?.template])).toEqual([
      ['domain.activated', 'success', 'domain-activated'],
      ['domain.failed', 'danger', 'domain-failed'],
      ['domain.renewed', 'success', undefined],
      ['domain.renewal_failed', 'danger', 'domain-renewal-failed'],
      ['domain.expiring', 'warning', 'domain-expiring'],
      ['domain.expired', 'danger', 'domain-expired'],
      ['domain.verification_required', 'warning', 'domain-verification-required'],
      ['domain.transfer_out', 'warning', 'domain-transfer-out'],
      ['domain.ended', 'info', 'domain-ended'],
    ]);
    expect(DOMAIN_EVENTS.every(({ webhook, scope }) => webhook && scope === 'domains:read')).toBe(true);
    expect(DOMAIN_EVENTS.every(({ notice }) => notice?.audience === 'customer')).toBe(true);
  });

  it('never send contact data or transfer codes', () => {
    expect(checkEventData(DOMAIN_EVENTS[0], { ...DATA, authCode: 'secret', owner: 'Ada' })).toEqual({
      data: DATA,
      problems: [],
    });
  });

  it('name the reason only for problems', () => {
    for (const { type, notice } of DOMAIN_EVENTS) {
      const isProblem = type === 'domain.failed' || type === 'domain.renewal_failed';

      expect(notice?.params).toEqual(isProblem ? [...PARAMS, 'errorCode'] : PARAMS);
      expect(notice?.resolveKey?.(DATA)).toBe(isProblem ? PROBLEM : undefined);
    }
  });

  it('end a problem once the domain is active, renewed or gone', () => {
    const ending = DOMAIN_EVENTS.filter(({ notice }) => notice?.resolves?.(DATA) === PROBLEM);

    expect(ending.map(({ type }) => type)).toEqual(['domain.activated', 'domain.renewed', 'domain.ended']);
  });
});
