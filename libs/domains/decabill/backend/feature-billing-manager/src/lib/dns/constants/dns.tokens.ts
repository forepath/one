import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { DnsPlansApi } from '../types/dns-plans.types';
import type { DnsServicesApi } from '../types/dns-services.types';

/** What the application answers for the area. */
export const DNS_PLANS = areaToken<DnsPlansApi>('dns', 'plans');
export const DNS_SERVICES = areaToken<DnsServicesApi>('dns', 'services');
