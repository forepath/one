import type { ProfileContribution, ProfileContributionsApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { AccountsOfProfilesService } from './accounts-of-profiles.service';
import { BackordersOfProfilesService } from './backorders-of-profiles.service';
import { DocumentsOfProfilesService } from './documents-of-profiles.service';
import { DunningOfProfilesService } from './dunning-of-profiles.service';
import { InventoryOfProfilesService } from './inventory-of-profiles.service';
import { InvoicesOfProfilesService } from './invoices-of-profiles.service';
import { OffersOfProfilesService } from './offers-of-profiles.service';
import { PaymentsOfProfilesService } from './payments-of-profiles.service';
import { ProjectsOfProfilesService } from './projects-of-profiles.service';
import { PromotionsOfProfilesService } from './promotions-of-profiles.service';
import { PurchasingOfProfilesService } from './purchasing-of-profiles.service';
import { ShopOfProfilesService } from './shop-of-profiles.service';
import { SubscriptionsOfProfilesService } from './subscriptions-of-profiles.service';
import { VehiclesOfProfilesService } from './vehicles-of-profiles.service';

/**
 * What the business areas that are still in this library know about customers, suppliers and employees. An area that
 * moves out takes its file along and contributes it with `PROFILE_CONTRIBUTIONS`.
 */
@Injectable()
export class ProfileContributionSourceService implements ProfileContributionsApi<EntityManager> {
  private readonly contributions: readonly ProfileContribution<EntityManager>[];

  constructor(
    invoices: InvoicesOfProfilesService,
    subscriptions: SubscriptionsOfProfilesService,
    payments: PaymentsOfProfilesService,
    backorders: BackordersOfProfilesService,
    dunning: DunningOfProfilesService,
    offers: OffersOfProfilesService,
    promotions: PromotionsOfProfilesService,
    shop: ShopOfProfilesService,
    projects: ProjectsOfProfilesService,
    purchasing: PurchasingOfProfilesService,
    inventory: InventoryOfProfilesService,
    vehicles: VehiclesOfProfilesService,
    documents: DocumentsOfProfilesService,
    accounts: AccountsOfProfilesService,
  ) {
    // Invoices come first, because their reason is the first that a refused deletion names.
    this.contributions = [
      invoices,
      subscriptions,
      payments,
      backorders,
      dunning,
      offers,
      promotions,
      shop,
      projects,
      purchasing,
      inventory,
      vehicles,
      documents,
      accounts,
    ];
  }

  listContributions(): readonly ProfileContribution<EntityManager>[] {
    return this.contributions;
  }
}
