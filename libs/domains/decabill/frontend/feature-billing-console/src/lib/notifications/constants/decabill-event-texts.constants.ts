import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

import { accountingEventTexts } from '../accounting/accounting-event-texts.labels';
import { alertsEventTexts } from '../alerts/alerts-event-texts.labels';
import { antivirusEventTexts } from '../antivirus/antivirus-event-texts.labels';
import { applicationStoreEventTexts } from '../application-store/application-store-event-texts.labels';
import { backupsEventTexts } from '../backups/backups-event-texts.labels';
import { catalogEventTexts } from '../catalog/catalog-event-texts.labels';
import { cloudAccountsEventTexts } from '../cloud-accounts/cloud-accounts-event-texts.labels';
import { costCentersEventTexts } from '../cost-centers/cost-centers-event-texts.labels';
import { dnsEventTexts } from '../dns/dns-event-texts.labels';
import { documentsEventTexts } from '../documents/documents-event-texts.labels';
import { domainsEventTexts } from '../domains/domains-event-texts.labels';
import { dunningEventTexts } from '../dunning/dunning-event-texts.labels';
import { filesEventTexts } from '../files/files-event-texts.labels';
import { interconnectEventTexts } from '../interconnect/interconnect-event-texts.labels';
import { inventoryEventTexts } from '../inventory/inventory-event-texts.labels';
import { invoicesEventTexts } from '../invoices/invoices-event-texts.labels';
import { meteringEventTexts } from '../metering/metering-event-texts.labels';
import { networkEventTexts } from '../network/network-event-texts.labels';
import { offersEventTexts } from '../offers/offers-event-texts.labels';
import { paymentsEventTexts } from '../payments/payments-event-texts.labels';
import { profilesEventTexts } from '../profiles/profiles-event-texts.labels';
import { projectsEventTexts } from '../projects/projects-event-texts.labels';
import { promotionsEventTexts } from '../promotions/promotions-event-texts.labels';
import { purchasingEventTexts } from '../purchasing/purchasing-event-texts.labels';
import { scriptsEventTexts } from '../scripts/scripts-event-texts.labels';
import { serversEventTexts } from '../servers/servers-event-texts.labels';
import { shippingEventTexts } from '../shipping/shipping-event-texts.labels';
import { shopEventTexts } from '../shop/shop-event-texts.labels';
import { spoolerEventTexts } from '../spooler/spooler-event-texts.labels';
import { subscriptionsEventTexts } from '../subscriptions/subscriptions-event-texts.labels';
import { taxCurrencyEventTexts } from '../tax-currency/tax-currency-event-texts.labels';
import { updatesEventTexts } from '../updates/updates-event-texts.labels';
import { vehiclesEventTexts } from '../vehicles/vehicles-event-texts.labels';

/** Names of the events for the webhooks page, until each area registers its own. */
export const DECABILL_EVENT_TEXTS: readonly (() => WebhookEventTexts)[] = [
  accountingEventTexts,
  alertsEventTexts,
  antivirusEventTexts,
  applicationStoreEventTexts,
  backupsEventTexts,
  catalogEventTexts,
  cloudAccountsEventTexts,
  costCentersEventTexts,
  dnsEventTexts,
  documentsEventTexts,
  domainsEventTexts,
  dunningEventTexts,
  filesEventTexts,
  interconnectEventTexts,
  inventoryEventTexts,
  invoicesEventTexts,
  meteringEventTexts,
  networkEventTexts,
  offersEventTexts,
  paymentsEventTexts,
  profilesEventTexts,
  projectsEventTexts,
  promotionsEventTexts,
  purchasingEventTexts,
  scriptsEventTexts,
  serversEventTexts,
  shippingEventTexts,
  shopEventTexts,
  spoolerEventTexts,
  subscriptionsEventTexts,
  taxCurrencyEventTexts,
  updatesEventTexts,
  vehiclesEventTexts,
];
