import type {
  AddonNavigationEntryDefinition,
  AddonNavigationVisibilityContext,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { DNS_MANAGER_NAVIGATION_ENTRY_ID, DNS_MANAGER_NAVIGATION_ICON } from '../constants/dns-manager.constants';
import { AdminDnsDomainsService } from '../services/admin-dns-domains.service';

/** The page with all zones in the administration. Zones can exist before a service uses the add-on. */
@Injectable()
export class AdminDomainsNavigation implements AddonNavigationEntryDefinition {
  readonly id = DNS_MANAGER_NAVIGATION_ENTRY_ID;
  readonly area = 'admin';
  readonly label = 'DNS zones';
  readonly icon = DNS_MANAGER_NAVIGATION_ICON;
  readonly order = 99;

  constructor(private readonly domains: AdminDnsDomainsService) {}

  async isVisible({ isAdmin }: AddonNavigationVisibilityContext): Promise<boolean> {
    return isAdmin && (await this.domains.hasZones());
  }
}
