import type {
  AddonNavigationEntryDefinition,
  AddonNavigationVisibilityContext,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { DNS_MANAGER_NAVIGATION_ENTRY_ID, DNS_MANAGER_NAVIGATION_ICON } from '../constants/dns-manager.constants';
import { DnsDomainsService } from '../services/dns-domains.service';

/** The page with all domains of a customer. */
@Injectable()
export class CustomerDomainsNavigation implements AddonNavigationEntryDefinition {
  readonly id = DNS_MANAGER_NAVIGATION_ENTRY_ID;
  readonly area = 'customer';
  readonly label = 'DNS';
  readonly icon = DNS_MANAGER_NAVIGATION_ICON;
  readonly order = 99;

  constructor(private readonly domains: DnsDomainsService) {}

  async isVisible({ userId }: AddonNavigationVisibilityContext): Promise<boolean> {
    return await this.domains.isVisible(userId);
  }
}
