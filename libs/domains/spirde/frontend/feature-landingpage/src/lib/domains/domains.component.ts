import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterModule } from '@angular/router';
import {
  formatPublicOfferingAmount,
  type PublicDomainEnding,
  PublicPlanBuilderService,
} from '@forepath/decabill/frontend/data-access-portal';
import { LandingCurrencyService } from '@forepath/shared/frontend/feature-landingpage';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, map, of, switchMap } from 'rxjs';

import { billingIntervalSuffix } from '../shared/billing-interval';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';
import { buildCatalogUrl, buildOrderUrl, injectPortalBaseUrl } from '../shared/portal-links';

/** Shorter lists are read faster than searched. */
const SEARCH_FROM = 9;

/** Domain endings that can be ordered, with their prices. */
@Component({
  selector: 'framework-spirde-domains',
  standalone: true,
  imports: [FpcButtonComponent, RouterModule, SpirdeCtaComponent, SpirdeFeatureGridComponent, SpirdePageHeroComponent],
  templateUrl: './domains.component.html',
  styleUrl: './domains.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeDomainsComponent {
  private readonly locale = inject(LOCALE_ID);
  private readonly portalBaseUrl = injectPortalBaseUrl();
  private readonly currency = inject(LandingCurrencyService).selected;
  private readonly attempt = signal(0);

  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly endings = signal<readonly PublicDomainEnding[]>([]);
  readonly search = signal('');
  readonly searchable = computed(() => this.endings().length >= SEARCH_FROM);
  readonly visibleEndings = computed(() => {
    // Whole names work too: `my-company.co.uk` finds `co.uk`.
    const term = this.search().trim().toLowerCase();
    const part = term.replace(/^\.+/, '');

    return this.searchable() && part
      ? this.endings().filter(({ ending }) => ending.includes(part) || term.endsWith(`.${ending}`))
      : this.endings();
  });

  readonly catalogUrl = buildCatalogUrl(this.portalBaseUrl, 'domain');
  readonly columns = {
    registration: $localize`:@@featureSpirde-domains-registration:New domain`,
    transfer: $localize`:@@featureSpirde-domains-transfer:Transfer`,
    renewal: $localize`:@@featureSpirde-domains-renewal:Renewal`,
  };

  readonly care: readonly SpirdeFeature[] = [
    {
      icon: 'signpost-split',
      title: $localize`:@@featureSpirde-domains-care-dns:DNS comes with it`,
      text: $localize`:@@featureSpirde-domains-care-dns-text:We set up the DNS zone together with the domain. You manage the records next to your servers, or use your own name servers.`,
    },
    {
      icon: 'arrow-repeat',
      title: $localize`:@@featureSpirde-domains-care-renewal:Renewed in time`,
      text: $localize`:@@featureSpirde-domains-care-renewal-text:Your domain is renewed before it expires, for as long as you keep it. You see the date and the price in the portal.`,
    },
    {
      icon: 'box-arrow-in-right',
      title: $localize`:@@featureSpirde-domains-care-own:Bring what you have`,
      text: $localize`:@@featureSpirde-domains-care-own-text:Move your domains to us with the transfer code, or leave them where they are and connect your own registrar account.`,
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-domains-meta-title:Domains and prices`,
      description: $localize`:@@featureSpirde-domains-meta-description:All domain endings you can register or transfer, with the price of the first year and of the renewal. DNS is set up along with the domain.`,
      keywords: $localize`:@@featureSpirde-domains-meta-keywords:register a domain, transfer a domain, domain prices, domain endings, managed DNS`,
    });

    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }

    const api = inject(PublicPlanBuilderService);
    const request = computed(() => ({ attempt: this.attempt(), currency: this.currency() ?? undefined }));

    toObservable(request)
      .pipe(
        switchMap(({ currency }) => {
          this.state.set('loading');

          return api.listDomainEndings(currency).pipe(
            map((endings) => endings as PublicDomainEnding[] | null),
            catchError(() => of(null)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((endings) => {
        this.endings.set(endings ?? []);
        this.state.set(endings ? 'ready' : 'failed');
      });
  }

  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  price(amount: number, entry: PublicDomainEnding): string {
    return formatPublicOfferingAmount(amount, entry.currency, this.locale);
  }

  interval(entry: PublicDomainEnding): string {
    return billingIntervalSuffix(entry.billingIntervalType, entry.billingIntervalValue);
  }

  orderUrl(entry: PublicDomainEnding): string {
    return buildOrderUrl(this.portalBaseUrl, { planId: entry.planId });
  }
}
