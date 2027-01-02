import { inject, Injectable } from '@angular/core';
import type {
  ContributorOffersApi,
  LoadedDialog,
  OfferedDialog,
} from '@forepath/decabill/frontend/util-contributor-host';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';
import type { ConsoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';
import type { ContributorOffer } from './contributor-ui.types';

/** What contributors offer to each other. Their code and state are loaded when somebody asks for the first time. */
@Injectable()
export class ContributorOffersService implements ContributorOffersApi {
  private readonly offers = inject(CONTRIBUTOR_UI_MODULES).flatMap((module) => module.offers ?? []);
  private readonly injectors = inject(ContributorInjectorsService);

  async find<T>(offer: ConsoleOffer<T>): Promise<T | null> {
    const entry = this.findEntry(offer);

    if (!entry?.service) return null;

    const [token, injector] = await Promise.all([entry.service(), this.injectors.load(entry.ui)]);

    return injector.get(token) as T;
  }

  async findDialog<Context>(offer: ConsoleOffer<Context>): Promise<LoadedDialog<Context> | null> {
    const entry = this.findEntry(offer);

    if (!entry?.dialog) return null;

    const [component, environmentInjector] = await Promise.all([entry.dialog(), this.injectors.load(entry.ui)]);

    return { component: component as OfferedDialog<Context>, environmentInjector };
  }

  private findEntry(offer: string): ContributorOffer | null {
    return this.offers.find((entry) => entry.offer === offer) ?? null;
  }
}
