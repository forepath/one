import type {
  AddonNavigationEntryDefinition,
  AddonNavigationVisibilityContext,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { DOMAIN_NAVIGATION_ENTRY_ID, DOMAIN_NAVIGATION_ICON } from '../constants/domain-manager.constants';
import { DomainsService } from '../services/domains.service';

/** The page with the domains of all customers. */
@Injectable()
export class AdminRegisteredDomainsNavigation implements AddonNavigationEntryDefinition {
  readonly id = DOMAIN_NAVIGATION_ENTRY_ID;
  readonly area = 'admin';
  readonly label = 'Domains';
  readonly icon = DOMAIN_NAVIGATION_ICON;
  readonly order = 97;

  constructor(private readonly domains: DomainsService) {}

  async isVisible({ isAdmin }: AddonNavigationVisibilityContext): Promise<boolean> {
    return isAdmin && (await this.domains.isVisible());
  }
}
