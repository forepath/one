import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminFileManagerFacade,
  BillingCapabilitiesFacade,
  buildAdminFileManagerCacheKey,
  type AdminFileManagerEntry,
  type AdminFileManagerView,
  type AdminFileVerifyResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  BillingTenantSwitchComponent,
  type BillingTenantSwitchOption,
} from '@forepath/decabill/frontend/feature-tenant-switch';
import { ENVIRONMENT, type Environment } from '@forepath/decabill/frontend/util-configuration';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSpinnerComponent,
  FpcTooltipComponent,
} from '@forepath/shared/frontend/ui-components';
import { hideModal, showModal } from '@forepath/shared/frontend/util-modal-flow';
import { combineLatest, map } from 'rxjs';

interface TreeNodeView {
  entry: AdminFileManagerEntry;
  depth: number;
}

@Component({
  selector: 'framework-admin-file-manager-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    BillingTenantSwitchComponent,
    FpcTooltipComponent,
  ],
  templateUrl: './admin-file-manager-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './admin-file-manager-page.component.scss',
})
export class AdminFileManagerPageComponent implements OnInit {
  private readonly facade = inject(AdminFileManagerFacade);
  private readonly notify = inject(NotifyService);
  private readonly capabilitiesFacade = inject(BillingCapabilitiesFacade);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  readonly homeTenantId = this.environment.billing?.tenantId?.trim() || 'default';
  readonly pageTitle = $localize`:@@featureAdminFileExplorer-title:File explorer`;
  readonly unifiedTabLabel = $localize`:@@featureAdminFileExplorer-tabUnified:Unified`;
  readonly unifiedSwitchNote = $localize`:@@featureAdminFileExplorer-unifiedNote:Files of all tenants`;
  readonly refreshAriaLabel = $localize`:@@featureAdminFileExplorer-refresh:Refresh`;
  readonly verifyAriaLabel = $localize`:@@featureAdminFileExplorer-verify:Verify file`;
  readonly searchAriaLabel = $localize`:@@featureAdminFileExplorer-search:Find by document ID`;
  readonly downloadAriaLabel = $localize`:@@featureAdminFileExplorer-download:Download`;
  readonly verifyModalTitle = $localize`:@@featureAdminFileExplorer-verifyModalTitle:Verify authenticity`;
  readonly searchModalTitle = $localize`:@@featureAdminFileExplorer-searchModalTitle:Find by document ID`;

  readonly selectedPath = signal<string | null>(null);
  readonly selectedType = signal<'file' | 'directory' | null>(null);
  readonly verifyModalOpen = signal(false);
  readonly searchModalOpen = signal(false);
  readonly selectedVerifyFile = signal<File | null>(null);
  readonly verifyFileInputKey = signal(0);
  readonly documentIdInput = signal('');

  private readonly destroyRef = inject(DestroyRef);
  readonly view$ = this.facade.view$;
  readonly viewTenantId$ = this.facade.viewTenantId$;
  readonly error$ = this.facade.error$;
  readonly downloadLoading$ = this.facade.downloadLoading$;
  readonly loadingPath$ = this.facade.loadingPath$;
  readonly verifyLoading$ = this.facade.verifyLoading$;
  readonly verifyResult$ = this.facade.verifyResult$;
  readonly verifyError$ = this.facade.verifyError$;
  readonly documentIdLookupLoading$ = this.facade.documentIdLookupLoading$;
  readonly documentIdLookupError$ = this.facade.documentIdLookupError$;
  readonly documentIdLookupSuccess$ = this.facade.documentIdLookupSuccess$;
  readonly globalViewsAllowed$ = this.capabilitiesFacade.globalViewsAllowed$;
  readonly viewableTenants$ = this.capabilitiesFacade.viewableTenants$;
  readonly fileSigningEnabled$ = this.capabilitiesFacade.fileSigningEnabled$;

  readonly showViewTabs$ = this.globalViewsAllowed$;

  readonly activeTabId$ = combineLatest([this.view$, this.viewTenantId$]).pipe(
    map(([view, viewTenantId]) => (view === 'unified' ? 'unified' : (viewTenantId ?? this.homeTenantId))),
  );

  readonly state = toSignal(this.facade.state$, { initialValue: null });
  readonly viewableTenants = toSignal(this.viewableTenants$, { initialValue: [] as string[] });
  readonly activeTabId = toSignal(this.activeTabId$, { initialValue: this.homeTenantId });
  /** Options of the header tenant switch: viewable tenants plus the unified (all tenants) tree. */
  readonly tenantSwitchOptions = computed<BillingTenantSwitchOption[]>(() => [
    ...this.viewableTenants().map((tenantId) => ({ id: tenantId, label: this.tenantTabLabel(tenantId) })),
    { id: 'unified', label: this.unifiedTabLabel, icon: 'buildings', description: this.unifiedSwitchNote },
  ]);
  private readonly verifyResult = toSignal(this.verifyResult$, { initialValue: null });

  constructor() {
    // Downloads from the tree run without a dialog: a failure becomes an error toast.
    watchMutationFeedback({
      loading$: this.facade.downloadLoading$,
      error$: this.facade.downloadError$,
      notify: this.notify,
      destroyRef: this.destroyRef,
    });
    effect(() => {
      if (!this.verifyResult()) {
        return;
      }

      this.selectedVerifyFile.set(null);
      this.verifyFileInputKey.update((key) => key + 1);
    });
  }

  readonly treeNodes = computed(() => {
    const state = this.state();

    if (!state) {
      return [] as TreeNodeView[];
    }

    const expanded = new Set(state.expandedPaths);
    const nodes: TreeNodeView[] = [];
    const walk = (path: string, depth: number): void => {
      const cacheKey = buildAdminFileManagerCacheKey(state.view, state.viewTenantId, path);
      const entries = state.directoriesByPath[cacheKey] ?? [];

      for (const entry of entries) {
        nodes.push({ entry, depth });

        if (entry.type === 'directory' && expanded.has(entry.path)) {
          walk(entry.path, depth + 1);
        }
      }
    };

    walk('', 0);

    return nodes;
  });

  ngOnInit(): void {
    this.capabilitiesFacade.loadCapabilities();
    this.facade.setView('tenant', this.homeTenantId);
    this.facade.listDirectory({ path: '', view: 'tenant', viewTenantId: this.homeTenantId });
  }

  tenantTabLabel(tenantId: string): string {
    if (!tenantId) {
      return tenantId;
    }

    return tenantId.charAt(0).toUpperCase() + tenantId.slice(1);
  }

  onTabChange(tabId: string | null): void {
    if (!tabId) {
      return;
    }

    if (tabId === 'unified') {
      this.facade.setView('unified');
      this.selectedPath.set(null);
      this.selectedType.set(null);
      this.facade.listDirectory({ path: '', view: 'unified' });

      return;
    }

    this.facade.setView('tenant', tabId);
    this.selectedPath.set(null);
    this.selectedType.set(null);
    this.facade.listDirectory({ path: '', view: 'tenant', viewTenantId: tabId });
  }

  onNodeActivate(entry: AdminFileManagerEntry): void {
    this.selectedPath.set(entry.path);
    this.selectedType.set(entry.type);

    if (entry.type !== 'directory') {
      return;
    }

    const state = this.state();
    const expanded = new Set(state?.expandedPaths ?? ['']);

    if (expanded.has(entry.path)) {
      this.facade.collapsePath(entry.path);

      return;
    }

    this.facade.expandPath(entry.path);

    const view = (state?.view ?? 'tenant') as AdminFileManagerView;
    const viewTenantId = state?.viewTenantId ?? this.homeTenantId;
    const cacheKey = buildAdminFileManagerCacheKey(view, view === 'unified' ? null : viewTenantId, entry.path);
    const cached = !!state?.directoriesByPath[cacheKey];

    this.facade.ensureDirectoryLoaded(
      {
        path: entry.path,
        view,
        viewTenantId: view === 'unified' ? undefined : viewTenantId,
      },
      cached,
    );
  }

  isExpanded(path: string): boolean {
    return (this.state()?.expandedPaths ?? ['']).includes(path);
  }

  isSelected(path: string): boolean {
    return this.selectedPath() === path;
  }

  contentHashesTooltip(entry: AdminFileManagerEntry): string {
    const hashes = entry.contentHashes;

    if (!hashes) {
      return 'Content hashes pending';
    }

    return [
      `MD5: ${hashes.md5}`,
      `SHA-1: ${hashes.sha1}`,
      `SHA-256: ${hashes.sha256}`,
      `SHA-512: ${hashes.sha512}`,
    ].join('\n');
  }

  signatureTooltip(entry: AdminFileManagerEntry): string {
    const signature = entry.signature;

    if (!signature || signature.status === 'pending') {
      return 'Signature pending';
    }

    return [
      `Status: ${signature.status}`,
      `Alg: ${signature.alg ?? '-'}`,
      `Version: ${signature.version ?? '-'}`,
      `Tenant: ${signature.tenantId ?? '-'}`,
      `Signed at: ${signature.signedAt ?? '-'}`,
      `Signature: ${signature.value ?? '-'}`,
    ].join('\n');
  }

  onDownloadEntry(entry: AdminFileManagerEntry, event?: Event): void {
    event?.stopPropagation();
    this.selectedPath.set(entry.path);
    this.selectedType.set(entry.type);

    const state = this.state();

    if (!state) {
      return;
    }

    const params = {
      path: entry.path,
      view: state.view,
      viewTenantId: state.view === 'unified' ? undefined : (state.viewTenantId ?? this.homeTenantId),
    };

    if (entry.type === 'file') {
      this.facade.downloadFile(params, entry.name);

      return;
    }

    this.facade.downloadArchive(params);
  }

  refreshRoot(): void {
    this.facade.refresh();
  }

  openVerifyModal(): void {
    this.selectedVerifyFile.set(null);
    this.facade.clearVerifyResult();
    showModal(this.verifyModalOpen);
  }

  onVerifyModalClosed(): void {
    hideModal(this.verifyModalOpen);
    this.selectedVerifyFile.set(null);
    this.facade.clearVerifyResult();
  }

  onVerifyFileSelected(files: FileList | null): void {
    this.selectedVerifyFile.set(files?.[0] ?? null);
    this.facade.clearVerifyResult();
  }

  submitVerify(): void {
    const file = this.selectedVerifyFile();

    if (!file) {
      return;
    }

    this.facade.verifyFile(file);
  }

  openSearchModal(): void {
    this.documentIdInput.set('');
    this.facade.clearDocumentIdLookup();
    showModal(this.searchModalOpen);
  }

  onSearchModalClosed(): void {
    hideModal(this.searchModalOpen);
    this.documentIdInput.set('');
    this.facade.clearDocumentIdLookup();
  }

  onDocumentIdInputChange(value: string): void {
    this.documentIdInput.set(value);
    this.facade.clearDocumentIdLookup();
  }

  submitDocumentIdLookup(): void {
    const documentId = this.documentIdInput().trim();

    if (!documentId) {
      return;
    }

    this.facade.downloadByDocumentId(documentId);
  }

  canSubmitDocumentIdLookup(): boolean {
    const normalized = this.documentIdInput().trim().toLowerCase();

    return /^[a-f0-9]{7}$/.test(normalized) || /^[a-f0-9]{40}$/.test(normalized);
  }

  verdictMessage(result: AdminFileVerifyResponse): string {
    switch (result.verdict) {
      case 'authentic':
        return $localize`:@@featureAdminFileExplorer-verdictAuthentic:Authentic. This file matches a signed registry entry.`;
      case 'unknown':
        return $localize`:@@featureAdminFileExplorer-verdictUnknown:Unknown. No matching signed file was found.`;
      case 'unsigned':
        return $localize`:@@featureAdminFileExplorer-verdictUnsigned:Digest matched a registry row, but the signature is missing or invalid.`;
      case 'signing_disabled':
        return $localize`:@@featureAdminFileExplorer-verdictSigningDisabled:File signing is not enabled on this deployment.`;
      default:
        return result.verdict;
    }
  }

  verdictVariant(result: AdminFileVerifyResponse): 'success' | 'warning' | 'danger' | 'info' {
    switch (result.verdict) {
      case 'authentic':
        return 'success';
      case 'unsigned':
        return 'warning';
      case 'unknown':
        return 'danger';
      default:
        return 'info';
    }
  }
}
