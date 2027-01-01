import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

import { providerCategories, type ProviderCategoryId } from './provider-catalog';

/** Every provider and storage protocol the platform supports, by category. */
@Component({
  selector: 'framework-spirde-providers',
  standalone: true,
  imports: [FpcButtonComponent, RouterModule, SpirdeCtaComponent, SpirdeFeatureGridComponent, SpirdePageHeroComponent],
  templateUrl: './providers.component.html',
  styleUrl: './providers.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeProvidersComponent {
  readonly categories = providerCategories(inject(LOCALE_ID));
  readonly categoryId = signal<ProviderCategoryId | null>(null);
  readonly visibleCategories = computed(() =>
    this.categories.filter(({ id }) => !this.categoryId() || id === this.categoryId()),
  );
  readonly visibleCount = computed(() =>
    this.visibleCategories().reduce((count, { entries }) => count + entries.length, 0),
  );

  /** What the provider does and what the platform does. */
  readonly roles: readonly SpirdeFeature[] = [
    {
      icon: 'building',
      title: $localize`:@@featureSpirde-providers-how-basis:The provider brings the basis`,
      text: $localize`:@@featureSpirde-providers-how-basis-text:Computing power, name servers or storage. The provider runs the hardware and the data center behind it.`,
    },
    {
      icon: 'gear',
      title: $localize`:@@featureSpirde-providers-how-platform:The platform does the work`,
      text: $localize`:@@featureSpirde-providers-how-platform-text:It sets up the server, manages DNS records and sends encrypted backups to your storage. You control all of it in one portal.`,
    },
    {
      icon: 'person-lock',
      title: $localize`:@@featureSpirde-providers-how-account:Our account or yours`,
      text: $localize`:@@featureSpirde-providers-how-account-text:Get the server from us, or connect your own account. Then it stays in your account, and you pay the provider directly.`,
    },
    {
      icon: 'diagram-3',
      title: $localize`:@@featureSpirde-providers-how-combine:Free to combine`,
      text: $localize`:@@featureSpirde-providers-how-combine-text:Servers at one provider, domains, DNS and backups at others. Interconnect links servers across providers.`,
      link: {
        label: $localize`:@@featureSpirde-providers-how-combine-link:How servers are connected`,
        routerLink: '/locations',
        fragment: 'technology',
      },
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-providers-meta-title:Multi-cloud hosting: supported providers`,
      description: $localize`:@@featureSpirde-providers-meta-description:The cloud providers, domain registrars, DNS providers and backup storage Spirde works with, in our cloud or in your own account.`,
      keywords: $localize`:@@featureSpirde-providers-meta-keywords:supported cloud providers, managed server Hetzner, managed server AWS, managed server Azure, domain registrar, Cloudflare DNS, S3 backup`,
    });
  }
}
