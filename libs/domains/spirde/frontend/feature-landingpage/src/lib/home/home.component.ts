import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterModule } from '@angular/router';
import { PublicPlanBuilderService, type PublicApplication } from '@forepath/decabill/frontend/data-access-portal';
import { SharedHeroMascotComponent, SharedMarkStackComponent } from '@forepath/shared/frontend/feature-landingpage';
import { FpcBadgeComponent, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, of } from 'rxjs';

import { SpirdeResellerIllustrationComponent } from '../illustrations/reseller-illustration/reseller-illustration.component';
import { SpirdeServiceIllustrationComponent } from '../illustrations/service-illustration/service-illustration.component';
import { countSites, MAP_PROVIDERS } from '../locations/datacenter-map';
import { SpirdeWorldMapComponent } from '../locations/world-map/world-map.component';
import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { MANAGED_FEATURES } from '../shared/managed-features';
import { SpirdeModuleGridComponent, type SpirdeModule } from '../shared/module-grid/module-grid.component';
import { SpirdeOperatingSystemsComponent } from '../shared/operating-systems/operating-systems.component';
import { useSpirdePageMeta } from '../shared/page-meta';
import { SpirdeShowcaseComponent } from '../shared/showcase/showcase.component';
import { SpirdeStepsComponent } from '../shared/steps/steps.component';
import { useStructuredData } from '../shared/structured-data';

/** Well-known applications for the tile (name in the catalog, title). */
const EXAMPLE_APPS = [
  ['nextcloud', 'Nextcloud'],
  ['wordpress', 'WordPress'],
  ['gitea', 'Gitea'],
  ['keycloak', 'Keycloak'],
  ['vaultwarden', 'Vaultwarden'],
  ['grafana', 'Grafana'],
  ['postgres', 'PostgreSQL'],
  ['uptime-kuma', 'Uptime Kuma'],
] as const;

@Component({
  selector: 'framework-spirde-home',
  standalone: true,
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    RouterModule,
    SharedHeroMascotComponent,
    SharedMarkStackComponent,
    SpirdeCtaComponent,
    SpirdeModuleGridComponent,
    SpirdeOperatingSystemsComponent,
    SpirdeResellerIllustrationComponent,
    SpirdeServiceIllustrationComponent,
    SpirdeShowcaseComponent,
    SpirdeStepsComponent,
    SpirdeWorldMapComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeHomeComponent {
  private readonly german = inject(LOCALE_ID).startsWith('de');

  readonly providers = MAP_PROVIDERS;
  readonly counts = this.countLocations();

  /** Hero feature badges, in the two rows of the badge band. */
  readonly heroBadgeRows: readonly (readonly string[])[] = [
    [
      $localize`:@@featureSpirde-home-badge-speed:Online in about 80 seconds`,
      $localize`:@@featureSpirde-home-badge-updates:Automatic updates`,
      $localize`:@@featureSpirde-home-badge-monitoring:Monitoring included`,
      $localize`:@@featureSpirde-home-badge-security:Antivirus and firewall`,
      $localize`:@@featureSpirde-home-badge-backups:Encrypted backups`,
      $localize`:@@featureSpirde-home-badge-price:See the price before you order`,
    ],
    [
      $localize`:@@featureSpirde-home-badge-place:Our cloud or yours`,
      $localize`:@@featureSpirde-home-badge-providers:${MAP_PROVIDERS.length}:COUNT: cloud providers`,
      $localize`:@@featureSpirde-home-badge-apps:Over 20 apps to install`,
      $localize`:@@featureSpirde-home-badge-network:Encrypted private networks`,
      $localize`:@@featureSpirde-home-badge-portal:One portal for everything`,
    ],
  ];
  /** Each band row repeats its badges four times: two identical halves, each wider than the band. */
  readonly heroBadgeCopies = [0, 1, 2, 3] as const;

  /** Stages between the order and the running server. */
  readonly launch = [
    { icon: 'cart-check', label: $localize`:@@featureSpirde-home-launch-1:Ordered` },
    { icon: 'hdd-stack', label: $localize`:@@featureSpirde-home-launch-2:Server` },
    { icon: 'terminal', label: $localize`:@@featureSpirde-home-launch-3:System` },
    { icon: 'check-lg', label: $localize`:@@featureSpirde-home-launch-4:Online` },
  ];

  /** The live list of the catalog; null until it is here (and in the prerendered page). */
  private readonly apps = signal<readonly PublicApplication[] | null>(null);
  readonly appCount = computed(() => {
    const count = this.apps()?.length;

    return count
      ? $localize`:@@featureSpirde-home-apps-count:${count}:COUNT: apps`
      : $localize`:@@featureSpirde-home-apps-count-fallback:Over 20 apps`;
  });
  readonly examples = computed(() => {
    const apps = this.apps();

    if (!apps?.length) {
      return EXAMPLE_APPS.map(([name, title]) => ({ name, title, icon: null }));
    }

    const listed = EXAMPLE_APPS.flatMap(([name]) => apps.find((app) => app.name === name) ?? []);

    return [...new Set([...listed, ...apps])].slice(0, EXAMPLE_APPS.length).map((app) => ({
      name: app.name,
      title: (this.german && app.title.de) || app.title.en,
      icon: app.icon,
    }));
  });

  readonly modules: readonly SpirdeModule[] = [
    { ...MANAGED_FEATURES.monitoring, wide: true },
    MANAGED_FEATURES.updates,
    MANAGED_FEATURES.antivirus,
    MANAGED_FEATURES.apps,
    MANAGED_FEATURES.containers,
    { ...MANAGED_FEATURES.backups, wide: true },
    { ...MANAGED_FEATURES.interconnect, wide: true },
    MANAGED_FEATURES.network,
    MANAGED_FEATURES.dns,
  ];

  readonly places = [
    {
      id: 'ours',
      icon: 'cloud',
      title: $localize`:@@featureSpirde-home-place-ours:In our cloud`,
      text: $localize`:@@featureSpirde-home-place-ours-text:You pick a plan and a location, we bring the server. One contract, one invoice.`,
      points: [
        $localize`:@@featureSpirde-home-place-ours-1:Server and management in one price`,
        $localize`:@@featureSpirde-home-place-ours-2:No provider account needed`,
        $localize`:@@featureSpirde-home-place-ours-3:Ready to use after an automatic setup`,
      ],
    },
    {
      id: 'yours',
      icon: 'person-lock',
      title: $localize`:@@featureSpirde-home-place-yours:In your cloud`,
      text: $localize`:@@featureSpirde-home-place-yours-text:You connect your own provider account, we run the service in it. Same panel, same features, same care.`,
      points: [
        $localize`:@@featureSpirde-home-place-yours-1:The server stays in your account`,
        $localize`:@@featureSpirde-home-place-yours-2:You pay the provider directly, with your own conditions`,
        $localize`:@@featureSpirde-home-place-yours-3:You pay us for the management`,
      ],
    },
  ];

  readonly steps = [
    {
      icon: 'sliders',
      title: $localize`:@@featureSpirde-home-step-1:Choose`,
      text: $localize`:@@featureSpirde-home-step-1-text:Pick plan, provider, location, server and add-ons in the cloud builder. The price updates as you go.`,
    },
    {
      icon: 'cart-check',
      title: $localize`:@@featureSpirde-home-step-2:Order`,
      text: $localize`:@@featureSpirde-home-step-2-text:Your selection moves to the portal with you. Create an account, check it and order.`,
    },
    {
      icon: 'rocket-takeoff',
      title: $localize`:@@featureSpirde-home-step-3:Use it`,
      text: $localize`:@@featureSpirde-home-step-3-text:The platform sets up the server, secures it and takes care of the routine work from then on.`,
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-home-meta-title:Get more out of your hosting`,
      description: $localize`:@@featureSpirde-home-meta-description:Hosting is getting more expensive. Managed servers from Spirde do more for the price: automated updates, monitoring, security and applications, in our cloud or your own account.`,
      keywords: $localize`:@@featureSpirde-home-meta-keywords:managed hosting, managed service provider, managed server, managed cloud, affordable managed hosting`,
    });
    useStructuredData('organization', {
      '@type': 'Organization',
      name: 'Spirde',
      legalName: 'IPvX UG (haftungsbeschränkt)',
      url: 'https://spirde.com',
      logo: 'https://spirde.com/assets/images/icon_colorful.svg',
      email: 'hi@spirde.com',
    });

    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      inject(PublicPlanBuilderService)
        .listApplications()
        .pipe(
          // The tile works without the live list.
          catchError(() => of([])),
          takeUntilDestroyed(),
        )
        .subscribe((apps) => this.apps.set(apps));
    }
  }

  private countLocations(): Array<{ label: string; value: number }> {
    const { cities, countries } = countSites(MAP_PROVIDERS);

    return [
      { label: $localize`:@@featureSpirde-home-count-providers:Cloud providers`, value: MAP_PROVIDERS.length },
      { label: $localize`:@@featureSpirde-home-count-cities:Cities`, value: cities },
      { label: $localize`:@@featureSpirde-home-count-countries:Countries`, value: countries },
    ];
  }
}
