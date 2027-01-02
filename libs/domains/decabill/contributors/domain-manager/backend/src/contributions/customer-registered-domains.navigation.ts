import type {
  AddonNavigationEntryDefinition,
  AddonNavigationVisibilityContext,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { DOMAIN_NAVIGATION_ENTRY_ID, DOMAIN_NAVIGATION_ICON } from '../constants/domain-manager.constants';
import { DomainsService } from '../services/domains.service';

/** The page with all domains of a customer. */
@Injectable()
export class CustomerRegisteredDomainsNavigation implements AddonNavigationEntryDefinition {
  readonly id = DOMAIN_NAVIGATION_ENTRY_ID;
  readonly area = 'customer';
  readonly label = 'Domains';
  readonly icon = DOMAIN_NAVIGATION_ICON;
  readonly order = 97;

  constructor(private readonly domains: DomainsService) {}

  async isVisible({ userId }: AddonNavigationVisibilityContext): Promise<boolean> {
    return await this.domains.isVisible(userId);
  }
}
