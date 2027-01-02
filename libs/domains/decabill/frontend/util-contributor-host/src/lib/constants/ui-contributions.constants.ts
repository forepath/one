import { defineUiContributionType } from '@forepath/shared/frontend/util-contributor-ui';

import type { CustomerTaskPresenters } from '../types/customer-task.types';
import type { DnsAccountSectionUi, DnsZonePageUi } from '../types/dns-pages.types';
import type { ServiceTabUi } from '../types/service-tab.types';

/** A tab on the detail page of a service. */
export const serviceTabUi = defineUiContributionType<ServiceTabUi>('decabill.service-tab');
/** Words for the tasks that the backend part puts on the dashboard of customers. */
export const customerTaskUi = defineUiContributionType<() => CustomerTaskPresenters>('decabill.customer-task');
/** The domains on the page of an own DNS account. */
export const dnsAccountSectionUi = defineUiContributionType<DnsAccountSectionUi>('decabill.dns-account-section');
/** The page of one DNS zone in the administration. Only the first one is used. */
export const dnsZonePageUi = defineUiContributionType<DnsZonePageUi>('decabill.dns-zone-page');
