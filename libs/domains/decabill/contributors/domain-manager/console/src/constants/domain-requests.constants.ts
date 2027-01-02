import type {
  DomainChangeArea,
  DomainChangeKind,
  DomainUpdate,
  DomainValueName,
  DomainView,
} from '../types/domain-requests.types';

/** Changes that the server answers with the changed domain. */
export const DOMAIN_UPDATE_KINDS: readonly DomainUpdate['kind'][] = [
  'setNameservers',
  'setSwitch',
  'setDnssec',
  'setContacts',
  'renew',
  'refresh',
  'retry',
];

export const DOMAIN_CHANGE_AREAS: Readonly<Record<DomainChangeKind, DomainChangeArea>> = {
  setNameservers: 'domain',
  setSwitch: 'domain',
  setDnssec: 'domain',
  setContacts: 'domain',
  renew: 'domain',
  refresh: 'domain',
  retry: 'domain',
  resendVerification: 'domain',
  revealAuthCode: 'authCode',
  saveContact: 'contactForm',
  deleteContact: 'contacts',
  sendContact: 'contacts',
};

/** What is forgotten when a view closes. */
export const DOMAIN_VIEWS: Readonly<
  Record<DomainView, { readonly values: readonly DomainValueName[]; readonly areas: readonly DomainChangeArea[] }>
> = {
  list: { values: ['domains', 'plans'], areas: [] },
  domain: { values: ['domain', 'operations', 'contacts'], areas: ['domain', 'authCode'] },
  contacts: { values: ['contacts'], areas: ['contacts'] },
  contactForm: { values: ['profile'], areas: ['contactForm'] },
  order: { values: ['orderChoices', 'checks', 'connectable'], areas: [] },
  orderSearch: { values: ['checks', 'connectable'], areas: [] },
};
