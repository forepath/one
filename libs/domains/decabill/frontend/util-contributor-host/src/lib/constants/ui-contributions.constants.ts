import { defineUiContributionType } from '@forepath/shared/frontend/util-contributor-ui';

import type { ServiceChartLinesUi } from '../types/chart-lines.types';
import type { NavigationPart } from '../types/console-navigation.types';
import type { ContributorOfferUi } from '../types/contributor-offer.types';
import type { CustomerTaskPresenters } from '../types/customer-task.types';
import type { DnsAccountSectionUi, DnsZonePageUi } from '../types/dns-pages.types';
import type { PageTabUi } from '../types/page-tab.types';
import type { OfferPlanFieldsUi, OrderPlanFieldsUi } from '../types/plan-fields.types';
import type { ServiceTabUi } from '../types/service-tab.types';

/** A tab on the detail page of a service. */
export const serviceTabUi = defineUiContributionType<ServiceTabUi>('decabill.service-tab');
/** Words for the tasks that the backend part puts on the dashboard of customers. */
export const customerTaskUi = defineUiContributionType<() => CustomerTaskPresenters>('decabill.customer-task');
/** The domains on the page of an own DNS account. */
export const dnsAccountSectionUi = defineUiContributionType<DnsAccountSectionUi>('decabill.dns-account-section');
/** The page of one DNS zone in the administration. Only the first one is used. */
export const dnsZonePageUi = defineUiContributionType<DnsZonePageUi>('decabill.dns-zone-page');
/** Lines in the charts of a service and of its usage. */
export const serviceChartLinesUi = defineUiContributionType<ServiceChartLinesUi>('decabill.service-chart-lines');
/** A tab on the detail page of another contributor. */
export const pageTabUi = defineUiContributionType<PageTabUi>('decabill.page-tab');
/** Something for other contributors. `offeredServiceUi` and `offeredDialogUi` build it. */
export const contributorOfferUi = defineUiContributionType<ContributorOfferUi>('decabill.offer');
/** The step of the order wizard for plans of one kind of service. */
export const orderPlanFieldsUi = defineUiContributionType<OrderPlanFieldsUi>('decabill.order-plan-fields');
/** The fields of a line in an offer for plans of one kind of service. */
export const offerPlanFieldsUi = defineUiContributionType<OfferPlanFieldsUi>('decabill.offer-plan-fields');
/** Pages of an area in the sidebar. Contributors use `routes`, which also check who may see them. */
export const navigationUi = defineUiContributionType<() => NavigationPart>('decabill.navigation');
