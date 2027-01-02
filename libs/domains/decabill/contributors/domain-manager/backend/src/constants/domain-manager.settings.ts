import { addonSettingsCategory } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** Administrators find all settings under Administration → Settings → Add-ons → Domain. */
const PAGE = { category: addonSettingsCategory('domain-manager'), group: 'Domain', scope: 'tenant' } as const;

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const DOMAIN_SETTINGS = defineSettings('domain-manager', {
  renewalLeadDays: {
    ...PAGE,
    env: 'BILLING_DOMAIN_RENEWAL_LEAD_DAYS',
    type: 'integer',
    min: 2,
    max: 60,
    default: '14',
    title: 'Renewal before expiry (days)',
    description:
      'Domains are renewed at the registrar this many days before they expire. A cancellation after that takes effect one period later.',
    /** Values outside the limits count as not set. */
    parse: (raw) => {
      const value = Number(raw);

      return Number.isInteger(value) && value >= 2 && value <= 60 ? value : 14;
    },
  },
  /** 0: never. */
  minBalance: {
    ...PAGE,
    env: 'BILLING_DOMAIN_MIN_BALANCE',
    type: 'integer',
    min: 0,
    max: 1_000_000,
    default: '0',
    title: 'Low registrar balance',
    description: 'Staff gets a to-do when the prepaid balance of a registrar falls below this amount. 0: never.',
    parse: (raw) => {
      const value = Number(raw);

      return Number.isFinite(value) && value > 0 ? value : 0;
    },
  },
  /** The host shows them next to the forms for own accounts. */
  outboundAddresses: {
    ...PAGE,
    env: 'BILLING_OUTBOUND_ADDRESSES',
    type: 'string',
    maxLength: 500,
    title: 'Our IP addresses',
    description:
      'Addresses the requests of this installation come from, separated by commas. Shown to customers whose registrar only accepts allowed addresses.',
  },
});
