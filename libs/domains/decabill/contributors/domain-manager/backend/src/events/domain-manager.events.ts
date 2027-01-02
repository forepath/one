import { event, eventKey } from '@forepath/shared/backend/util-contributors';

import {
  DOMAIN_ACTIVATED_EMAIL,
  DOMAIN_ENDED_EMAIL,
  DOMAIN_EXPIRED_EMAIL,
  DOMAIN_EXPIRING_EMAIL,
  DOMAIN_FAILED_EMAIL,
  DOMAIN_RENEWAL_FAILED_EMAIL,
  DOMAIN_TRANSFER_OUT_EMAIL,
  DOMAIN_VERIFICATION_REQUIRED_EMAIL,
} from '../constants/domain-emails.constants';
import { DomainEventPayload } from '../dto/domain-events.dto';

/** A refused order or renewal. It ends once the domain is active, renewed or not ours anymore. */
const problemKey = eventKey('domain.problem', 'domainId');
const DOMAIN = { payload: DomainEventPayload, scope: 'domains:read', webhook: true } as const;
const PARAMS = ['subscriptionId', 'itemId', 'domainId', 'name', 'action', 'expiresAt'] as const;
const NOTICE = { audience: 'customer', params: PARAMS } as const;
const PROBLEM = {
  audience: 'customer',
  severity: 'danger',
  params: [...PARAMS, 'errorCode'],
  resolveKey: problemKey,
} as const;

export const DOMAIN_EVENTS = [
  event('domain.activated', {
    ...DOMAIN,
    notice: { ...NOTICE, severity: 'success', resolves: problemKey },
    email: DOMAIN_ACTIVATED_EMAIL,
  }),
  event('domain.failed', { ...DOMAIN, notice: PROBLEM, email: DOMAIN_FAILED_EMAIL }),
  // No email: the invoice of the period tells the customer
  event('domain.renewed', { ...DOMAIN, notice: { ...NOTICE, severity: 'success', resolves: problemKey } }),
  event('domain.renewal_failed', { ...DOMAIN, notice: PROBLEM, email: DOMAIN_RENEWAL_FAILED_EMAIL }),
  event('domain.expiring', {
    ...DOMAIN,
    notice: { ...NOTICE, severity: 'warning' },
    email: DOMAIN_EXPIRING_EMAIL,
  }),
  event('domain.expired', { ...DOMAIN, notice: { ...NOTICE, severity: 'danger' }, email: DOMAIN_EXPIRED_EMAIL }),
  event('domain.verification_required', {
    ...DOMAIN,
    notice: { ...NOTICE, severity: 'warning' },
    email: DOMAIN_VERIFICATION_REQUIRED_EMAIL,
  }),
  event('domain.transfer_out', {
    ...DOMAIN,
    notice: { ...NOTICE, severity: 'warning' },
    email: DOMAIN_TRANSFER_OUT_EMAIL,
  }),
  event('domain.ended', {
    ...DOMAIN,
    notice: { ...NOTICE, severity: 'info', resolves: problemKey },
    email: DOMAIN_ENDED_EMAIL,
  }),
];
