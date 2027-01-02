import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { contributorPageLink } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { AppInstallModalComponent } from '../../components/app-install-modal/app-install-modal.component';
import { AppStoreIconComponent } from '../../components/app-store-icon/app-store-icon.component';
import {
  APP_STORE_ADMIN_ROUTE_DATA_KEY,
  APP_STORE_INSTALLATIONS_PAGE_ID,
} from '../../constants/application-store.constants';
import {
  appCategoryLabel,
  appCategoryLabels,
  appCategoryOptions,
  appImageNotice,
  appText,
  targetLabels,
  targetsText,
} from '../../labels/app-store-catalog.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppCatalogFacade } from '../../state/app-catalog/app-catalog.facade';
import type { AppStoreApp, AppTemplate } from '../../types/application-store.types';
import { targetsOf } from '../../utils/app-store-targets.utils';

type TargetFilter = '' | 'both' | 'server' | 'swarm';

function supportsTarget(app: AppStoreApp, filter: TargetFilter): boolean {
  const targets = targetsOf(app);

  if (!filter) return true;

  return filter === 'both' ? targets.length > 1 : targets.includes(filter);
}

/**
 * The store (customer `/addons/application-store`): every installable application of the template repositories with
 * its licence and versions; installing opens the wizard. Admins (`/administration/extensions/application-store`)
 * see system apps and the policy findings of each version instead of installing.
 */
@Component({
  selector: 'decabill-app-store-catalog-page',
  imports: [
    CommonModule,
    FormsModule,
    AppInstallModalComponent,
    AppStoreIconComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    RouterLink,
  ],
  templateUrl: './app-store-catalog-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreCatalogPageComponent implements OnInit {
  private readonly facade = inject(AppCatalogFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data?.[APP_STORE_ADMIN_ROUTE_DATA_KEY] === true;
  readonly t = {
    title: $localize`:@@application-store-catalogTitle:Application Store`,
    adminTitle: $localize`:@@application-store-catalogAdminTitle:Application Store (templates)`,
    backToDashboard: $localize`:@@application-store-backToDashboard:Back to dashboard`,
    search: $localize`:@@application-store-search:Search`,
    imageNotice: appImageNotice(),
    empty: $localize`:@@application-store-noApps:No applications available yet.`,
    colApp: $localize`:@@application-store-colApp:Application`,
    colCategories: $localize`:@@application-store-colCategories:Categories`,
    category: $localize`:@@application-store-category:Category`,
    allCategories: $localize`:@@application-store-allCategories:All categories`,
    target: $localize`:@@application-store-runsOn:Runs on`,
    allTargets: $localize`:@@application-store-allTargets:Servers and swarms`,
    bothTargets: $localize`:@@application-store-bothTargets:Server and swarm`,
    noMatches: $localize`:@@application-store-noAppsFound:No application matches the search.`,
    colLicense: $localize`:@@application-store-license:Licence`,
    colVersion: $localize`:@@application-store-colLatest:Latest version`,
    colRepository: $localize`:@@application-store-repository:Repository`,
    official: $localize`:@@application-store-official:Official`,
    system: $localize`:@@application-store-system:System`,
    install: $localize`:@@application-store-install:Install`,
    homepage: $localize`:@@application-store-homepage:Website`,
    source: $localize`:@@application-store-source:Source code`,
    findings: $localize`:@@application-store-findings:Policy check`,
    noFindings: $localize`:@@application-store-noFindings:No findings: every version can be installed.`,
    myApps: $localize`:@@application-store-myApplications:My applications`,
    notInstallable: $localize`:@@application-store-notInstallableShort:Not installable`,
  };

  private readonly categoryLabels = appCategoryLabels();

  readonly apps = signal<AppStoreApp[]>([]);
  /** Chosen category (empty: all); the draft is applied with the filter panel's button. */
  readonly category = signal('');
  readonly filtersOpen = signal(false);
  categoryDraft = '';
  /** `server`, `swarm` or `both` (empty: all), applied like the category. */
  readonly target = signal<TargetFilter>('');
  targetDraft: TargetFilter = '';
  readonly targetNames = targetLabels();
  readonly categories = computed(() => appCategoryOptions(this.apps(), this.categoryLabels));
  readonly visibleApps = computed(() => {
    const category = this.category();
    const target = this.target();

    return this.apps().filter((app) => (!category || app.categories.includes(category)) && supportsTarget(app, target));
  });
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly installOpen = signal(false);
  readonly installApp = signal<AppStoreApp | null>(null);
  readonly findingsOpen = signal(false);
  readonly findings = signal<AppTemplate[]>([]);
  readonly findingsApp = signal<AppStoreApp | null>(null);

  readonly columns: FpcTableColumn<AppStoreApp>[] = [
    {
      id: 'app',
      label: this.t.colApp,
      value: (row) => `${this.text(row.title, row.name)} ${this.text(row.summary)}`,
      required: true,
    },
    {
      id: 'categories',
      label: this.t.colCategories,
      value: (row) => row.categories.map((id) => appCategoryLabel(this.categoryLabels, id)).join(', '),
      priority: 3,
    },
    { id: 'targets', label: this.t.target, value: targetsText, priority: 2 },
    { id: 'license', label: this.t.colLicense, value: (row) => row.license, priority: 2, mono: true },
    { id: 'version', label: this.t.colVersion, value: (row) => row.latestVersion ?? '', align: 'end' },
    ...(this.adminMode
      ? [{ id: 'repository', label: this.t.colRepository, value: (row: AppStoreApp) => row.repositoryName }]
      : []),
  ];

  readonly rowMenu = (row: AppStoreApp): FpcMenuItem[] => [
    ...(!this.adminMode && row.role === 'app'
      ? [{ id: 'install', label: this.t.install, icon: 'download', disabled: !row.latestVersion }]
      : []),
    ...(this.adminMode ? [{ id: 'findings', label: this.t.findings, icon: 'shield-check' }] : []),
    ...(row.homepage
      ? [{ id: 'homepage', label: this.t.homepage, icon: 'box-arrow-up-right', dividerBefore: true }]
      : []),
    ...(row.source ? [{ id: 'source', label: this.t.source, icon: 'code-slash' }] : []),
  ];

  ngOnInit(): void {
    this.reload();
  }

  text(value: Parameters<typeof appText>[0], fallback = ''): string {
    return appText(value, this.locale, fallback);
  }

  applyFilters(): void {
    this.category.set(this.categoryDraft);
    this.target.set(this.targetDraft);
  }

  clearFilters(): void {
    this.categoryDraft = '';
    this.category.set('');
    this.targetDraft = '';
    this.target.set('');
  }

  installationsLink(): string[] {
    return contributorPageLink(this.adminMode ? 'admin' : 'customer', APP_STORE_INSTALLATIONS_PAGE_ID);
  }

  reload(): void {
    this.loading.set(true);
    this.facade
      .catalog(this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (apps) => {
          this.loading.set(false);
          this.error.set(null);
          this.apps.set(apps);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  onActivate(row: AppStoreApp): void {
    this.onRowAction(row, this.adminMode ? 'findings' : 'install');
  }

  onRowAction(row: AppStoreApp, action: string): void {
    if (action === 'install' && row.latestVersion && row.role === 'app') {
      this.installApp.set(row);
      this.installOpen.set(true);
    } else if (action === 'findings') {
      this.openFindings(row);
    } else if (action === 'homepage' && row.homepage) {
      window.open(row.homepage, '_blank', 'noopener,noreferrer');
    } else if (action === 'source' && row.source) {
      window.open(row.source, '_blank', 'noopener,noreferrer');
    }
  }

  installed(): void {
    void this.router.navigate(this.installationsLink());
  }

  private openFindings(row: AppStoreApp): void {
    this.findingsApp.set(row);
    this.findings.set([]);
    this.findingsOpen.set(true);

    for (const version of row.versions) {
      this.facade
        .template(row.repositoryId, row.name, version.version, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (template) => this.findings.update((list) => [...list, template]) });
    }
  }
}
