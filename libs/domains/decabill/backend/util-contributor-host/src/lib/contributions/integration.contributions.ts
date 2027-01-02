import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';

import type { AccountingCountryProfile, ChartTemplate } from '../accounting/accounting-country.types';
import type { CollectionProvider } from '../collections/collection-provider.types';
import type { PaymentProcessor } from '../payments/payment-processor.types';
import type { PostalProvider } from '../postal/postal-provider.types';
import type { ShipmentCarrierDefinition } from '../shipments/shipment-carrier.types';
import type { IntegratedStackModule } from '../stacks/integrated-stack.types';
import type { ScriptModule } from '../stacks/script-module.types';

/** Accounting of one country: its charts of accounts, tax returns and statements. */
export interface AccountingCountry {
  readonly profile: AccountingCountryProfile;
  /** All templates that the profile names. */
  readonly templates: readonly ChartTemplate[];
}

const CARRIER_CODE = /^[a-z][a-z0-9_]{1,23}$/;
const TRACKING_URL = /^https:\/\/[^\s]*\{number\}[^\s]*$/;

/** Records store the type, so it is the key of the contributor and never changes. */
const typed = (type: string | undefined, key: string): string | null =>
  type === key ? null : `its type "${type}" is not "${key}"`;

/** Takes payments of invoices. Its type has to be the key of the contributor. */
export const paymentProcessor: ContributionType<PaymentProcessor> = defineContributionType<PaymentProcessor>({
  id: 'decabill.payment-processor',
  validate: (processor, { key }) => typed(processor.getType?.(), key),
});

/** Prints and posts letters. */
export const postalProvider: ContributionType<PostalProvider> = defineContributionType<PostalProvider>({
  id: 'decabill.postal-provider',
  validate: (provider, { key }) => typed(provider.getType?.(), key),
});

/** Takes over unpaid claims. Cases store its type, which never changes. */
export const collectionProvider: ContributionType<CollectionProvider> = defineContributionType<CollectionProvider>({
  id: 'decabill.collection-provider',
  validate: (provider) => (provider.getType?.() ? null : 'it has no type'),
});

/** Delivers parcels. */
export const shipmentCarrier: ContributionType<ShipmentCarrierDefinition> =
  defineContributionType<ShipmentCarrierDefinition>({
    id: 'decabill.shipment-carrier',
    validate: ({ code, label, trackingUrl }) => {
      if (!CARRIER_CODE.test(code) || code === 'other') return `the code "${code}" is not allowed`;

      if (!label) return 'it has no name';

      return TRACKING_URL.test(trackingUrl) ? null : 'the tracking address needs https and the part {number}';
    },
  });

/** The rules of one country for the books. */
export const accountingCountry: ContributionType<AccountingCountry> = defineContributionType<AccountingCountry>({
  id: 'decabill.accounting-country',
  validate: ({ profile, templates }) => {
    const keys = templates.map(({ key }) => key);
    const missing = [profile.defaultTemplate, ...profile.templates].find((key) => !keys.includes(key));

    return missing ? `the chart of accounts "${missing}" is missing` : null;
  },
});

/** A product that is installed on a new server together with its settings. */
export const integratedStack: ContributionType<IntegratedStackModule> = defineContributionType<IntegratedStackModule>({
  id: 'decabill.integrated-stack',
  validate: (stack, { key }) => (stack.key === key ? null : `its key is "${stack.key}" and not "${key}"`),
});

/** A script that sets up a new server. */
export const scriptModule: ContributionType<ScriptModule> = defineContributionType<ScriptModule>({
  id: 'decabill.script-module',
  validate: (script, { key }) => (script.key === key ? null : `its key is "${script.key}" and not "${key}"`),
});
