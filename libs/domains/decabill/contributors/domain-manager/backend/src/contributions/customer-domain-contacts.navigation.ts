import type {
  AddonNavigationEntryDefinition,
  AddonNavigationVisibilityContext,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { DOMAIN_CONTACTS_ENTRY_ID, DOMAIN_CONTACTS_ICON } from '../constants/domain-manager.constants';
import { DomainsService } from '../services/domains.service';

/** The page with the contacts that a customer uses for domains. */
@Injectable()
export class CustomerDomainContactsNavigation implements AddonNavigationEntryDefinition {
  readonly id = DOMAIN_CONTACTS_ENTRY_ID;
  readonly area = 'customer';
  readonly label = 'Domain contacts';
  readonly icon = DOMAIN_CONTACTS_ICON;
  readonly order = 98;

  constructor(private readonly domains: DomainsService) {}

  async isVisible({ userId }: AddonNavigationVisibilityContext): Promise<boolean> {
    return await this.domains.isVisible(userId);
  }
}
