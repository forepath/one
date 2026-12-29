import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterModule } from '@angular/router';
import { PublicPlanBuilderService, type PublicApplication } from '@forepath/decabill/frontend/data-access-portal';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, of, switchMap } from 'rxjs';

import { SpirdeCtaComponent } from '../shared/cta/cta.component';
import { SpirdeFeatureGridComponent, type SpirdeFeature } from '../shared/feature-grid/feature-grid.component';
import { SpirdePageHeroComponent } from '../shared/page-hero/page-hero.component';
import { useSpirdePageMeta } from '../shared/page-meta';

interface AppEntry {
  name: string;
  title: string;
  summary: string;
  categories: string[];
  license: string;
  version: string;
  homepage: string | null;
  icon: string | null;
}

/** Categories of the official catalog; others show their id. */
const CATEGORY_LABELS: Record<string, string> = {
  ai: $localize`:@@featureSpirde-cat-ai:AI`,
  analytics: $localize`:@@featureSpirde-cat-analytics:Analytics`,
  automation: $localize`:@@featureSpirde-cat-automation:Automation`,
  billing: $localize`:@@featureSpirde-cat-billing:Billing`,
  business: $localize`:@@featureSpirde-cat-business:Business`,
  cache: $localize`:@@featureSpirde-cat-cache:Cache`,
  cms: $localize`:@@featureSpirde-cat-cms:Content management`,
  crm: $localize`:@@featureSpirde-cat-crm:Customer relations`,
  database: $localize`:@@featureSpirde-cat-database:Databases`,
  'developer-tools': $localize`:@@featureSpirde-cat-developer:Developer tools`,
  'e-commerce': $localize`:@@featureSpirde-cat-e-commerce:Online shops`,
  education: $localize`:@@featureSpirde-cat-education:Learning`,
  framework: $localize`:@@featureSpirde-cat-framework:Frameworks`,
  identity: $localize`:@@featureSpirde-cat-identity:Identity`,
  iot: $localize`:@@featureSpirde-cat-iot:IoT`,
  'it-management': $localize`:@@featureSpirde-cat-it-management:IT management`,
  knowledge: $localize`:@@featureSpirde-cat-knowledge:Knowledge`,
  marketing: $localize`:@@featureSpirde-cat-marketing:Marketing`,
  media: $localize`:@@featureSpirde-cat-media:Media`,
  messaging: $localize`:@@featureSpirde-cat-messaging:Messaging`,
  monitoring: $localize`:@@featureSpirde-cat-monitoring:Monitoring`,
  networking: $localize`:@@featureSpirde-cat-networking:Networking`,
  productivity: $localize`:@@featureSpirde-cat-productivity:Productivity`,
  'project-management': $localize`:@@featureSpirde-cat-project-management:Project management`,
  runtime: $localize`:@@featureSpirde-cat-runtime:Programming languages`,
  search: $localize`:@@featureSpirde-cat-search:Search`,
  security: $localize`:@@featureSpirde-cat-security:Security`,
  storage: $localize`:@@featureSpirde-cat-storage:Storage`,
  telephony: $localize`:@@featureSpirde-cat-telephony:Telephony`,
  website: $localize`:@@featureSpirde-cat-website:Websites`,
};

@Component({
  selector: 'framework-spirde-apps',
  standalone: true,
  imports: [FpcButtonComponent, RouterModule, SpirdeCtaComponent, SpirdeFeatureGridComponent, SpirdePageHeroComponent],
  templateUrl: './apps.component.html',
  styleUrl: './apps.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeAppsComponent {
  private readonly german = inject(LOCALE_ID).startsWith('de');
  private readonly attempt = signal(0);

  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly apps = signal<AppEntry[]>([]);
  readonly search = signal('');
  readonly category = signal<string | null>(null);

  readonly categories = computed(() =>
    [...new Set(this.apps().flatMap((app) => app.categories))]
      .map((id) => ({ id, label: CATEGORY_LABELS[id] ?? id }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  );
  readonly visibleApps = computed(() => {
    const term = this.search().trim().toLowerCase();
    const category = this.category();

    return this.apps().filter(
      (app) =>
        (!category || app.categories.includes(category)) &&
        (!term ||
          `${app.title} ${app.summary} ${app.categories.map((id) => CATEGORY_LABELS[id] ?? id).join(' ')}`
            .toLowerCase()
            .includes(term)),
    );
  });

  readonly care: readonly SpirdeFeature[] = [
    {
      icon: 'magic',
      title: $localize`:@@featureSpirde-apps-care-install:Installed for you`,
      text: $localize`:@@featureSpirde-apps-care-install-text:Pick an application and a host name. Database, passwords and HTTPS are set up along with it.`,
    },
    {
      icon: 'patch-check',
      title: $localize`:@@featureSpirde-apps-care-signed:From a signed catalog`,
      text: $localize`:@@featureSpirde-apps-care-signed-text:The platform checks the signature of the catalog before it installs or updates anything.`,
    },
    {
      icon: 'unlock',
      title: $localize`:@@featureSpirde-apps-care-open:Open source, your data`,
      text: $localize`:@@featureSpirde-apps-care-open-text:The applications run on your own server. There is no license to rent and no lock-in.`,
    },
  ];

  constructor() {
    useSpirdePageMeta({
      title: $localize`:@@featureSpirde-apps-meta-title:Managed open source applications`,
      description: $localize`:@@featureSpirde-apps-meta-description:Open source applications you can install on your managed server with a few clicks, with HTTPS, generated passwords and updates.`,
      keywords: $localize`:@@featureSpirde-apps-meta-keywords:managed open source hosting, self hosted applications, managed Nextcloud, managed Docker`,
    });

    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }

    const builder = inject(PublicPlanBuilderService);

    toObservable(this.attempt)
      .pipe(
        switchMap(() => {
          this.state.set('loading');

          return builder.listApplications().pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((apps) => {
        this.apps.set((apps ?? []).map((app) => this.toEntry(app)));
        this.state.set(apps ? 'ready' : 'failed');
      });
  }

  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  private toEntry(app: PublicApplication): AppEntry {
    return {
      name: app.name,
      title: (this.german && app.title.de) || app.title.en,
      summary: (this.german && app.summary.de) || app.summary.en,
      categories: app.categories,
      license: app.license,
      version: app.appVersion,
      // Catalog data: only web links become links.
      homepage: app.homepage && /^https?:\/\//i.test(app.homepage) ? app.homepage : null,
      icon: app.icon,
    };
  }
}
