import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { MANAGED_FEATURES } from '../shared/managed-features';
import { SpirdeModuleGridComponent, type SpirdeModule } from '../shared/module-grid/module-grid.component';
import { SpirdeNightComponent } from '../shared/night/night.component';
import { SpirdeOperatingSystemsComponent } from '../shared/operating-systems/operating-systems.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

@Component({
  selector: 'framework-spirde-features',
  standalone: true,
  imports: [
    SpirdeOperatingSystemsComponent,
    FpcButtonComponent,
    RouterModule,
    SpirdeCtaComponent,
    SpirdeFeatureGridComponent,
    SpirdeModuleGridComponent,
    SpirdeNightComponent,
    SpirdePageHeroComponent,
  ],
  templateUrl: './features.component.html',
  styleUrl: './features.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeFeaturesComponent {
  readonly operation: readonly SpirdeModule[] = [
    { ...MANAGED_FEATURES.monitoring, wide: true },
    MANAGED_FEATURES.alerts,
    MANAGED_FEATURES.updates,
    MANAGED_FEATURES.antivirus,
    MANAGED_FEATURES.backups,
  ];
  readonly software: readonly SpirdeModule[] = [
    {
      ...MANAGED_FEATURES.apps,
      link: { label: $localize`:@@featureSpirde-features-apps-link:See the applications`, routerLink: '/apps' },
    },
    MANAGED_FEATURES.containers,
  ];
  readonly network: readonly SpirdeModule[] = [
    MANAGED_FEATURES.network,
    MANAGED_FEATURES.dns,
    {
      ...MANAGED_FEATURES.domains,
      link: { label: $localize`:@@featureSpirde-features-domains-link:See the endings`, routerLink: '/domains' },
    },
    {
      ...MANAGED_FEATURES.interconnect,
      link: {
        label: $localize`:@@featureSpirde-features-interconnect-link:See the locations`,
        routerLink: '/locations',
      },
    },
  ];
  readonly administration: readonly SpirdeFeature[] = [
    {
      icon: 'receipt',
      title: $localize`:@@featureSpirde-features-billing:Clear invoices`,
      text: $localize`:@@featureSpirde-features-billing-text:Invoices, payments and contracts in the portal, as e-invoices where your accounting needs them.`,
    },
    {
      icon: 'bell',
      title: $localize`:@@featureSpirde-features-notifications:Notifications`,
      text: $localize`:@@featureSpirde-features-notifications-text:Decide who gets which message: technical notices to the team, invoices to accounting.`,
    },
    {
      icon: 'code-slash',
      title: $localize`:@@featureSpirde-features-api:API and webhooks`,
      text: $localize`:@@featureSpirde-features-api-text:Connect your own tools with access tokens that only have the rights they need.`,
    },
    {
      icon: 'plus-square',
      title: $localize`:@@featureSpirde-features-scope-included:Included or optional`,
      text: $localize`:@@featureSpirde-features-scope-included-text:Monitoring comes with every server. The other functions are add-ons: some are part of a plan, others you add. The cloud builder lists them with their price.`,
      link: { label: $localize`:@@featureSpirde-how-s-build-link:Open the cloud builder`, routerLink: '/cloud' },
    },
    {
      icon: 'terminal',
      title: $localize`:@@featureSpirde-features-scope-os:Run what you prefer`,
      text: $localize`:@@featureSpirde-features-scope-os-text:Your cloud server starts from a Linux image you know, and the managed features run on all of them. Which images you can pick depends on the provider and the plan.`,
    },
    {
      icon: 'person',
      title: $localize`:@@featureSpirde-features-scope-yours:What stays with you`,
      text: $localize`:@@featureSpirde-features-scope-yours-text:We do not look after software you develop or install outside the platform. Backups go to storage you bring along, so its contract and its costs are yours. If you need more, talk to us first.`,
      link: { label: $localize`:@@featureSpirde-cta-contact:Talk to us`, routerLink: '/contact' },
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-features-meta-title:Managed server: features and add-ons`,
      description: $localize`:@@featureSpirde-features-meta-description:Monitoring, alerts, updates, antivirus, backups, firewall, DNS, private networks, containers and applications: what Spirde takes care of on your server.`,
      keywords: $localize`:@@featureSpirde-features-meta-keywords:managed server features, patch management, server backup, server monitoring, managed firewall, private network`,
    });
  }
}
