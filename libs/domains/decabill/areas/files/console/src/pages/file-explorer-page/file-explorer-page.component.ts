import { ChangeDetectionStrategy, Component, computed, inject, type OnInit } from '@angular/core';
import { FILES_AREA } from '@decabill/files-api';
import {
  BillingTenantSwitchComponent,
  type BillingTenantSwitchOption,
} from '@forepath/decabill/frontend/feature-tenant-switch';
import { CONSOLE_CAPABILITIES } from '@forepath/decabill/frontend/util-contributor-host';
import { FpcButtonComponent, FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { DocumentIdModalComponent } from '../../components/document-id-modal/document-id-modal.component';
import { FileTreeComponent } from '../../components/file-tree/file-tree.component';
import { VerifyFileModalComponent } from '../../components/verify-file-modal/verify-file-modal.component';
import { UNIFIED_TENANT } from '../../constants/file-explorer.constants';
import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';

/** All stored files of a tenant, or of all tenants, as folders. */
@Component({
  selector: 'decabill-file-explorer-page',
  imports: [
    BillingTenantSwitchComponent,
    DocumentIdModalComponent,
    FileTreeComponent,
    FpcButtonComponent,
    FpcPageHeaderComponent,
    VerifyFileModalComponent,
  ],
  templateUrl: './file-explorer-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileExplorerPageComponent implements OnInit {
  protected readonly facade = inject(FileExplorerFacade);
  protected readonly capabilities = inject(CONSOLE_CAPABILITIES);

  protected readonly pageTitle = $localize`:@@files-title:File explorer`;
  protected readonly refreshLabel = $localize`:@@files-refresh:Refresh`;
  protected readonly verifyLabel = $localize`:@@files-verify:Verify file`;
  protected readonly searchLabel = $localize`:@@files-search:Find by document ID`;

  protected readonly tenants = computed<BillingTenantSwitchOption[]>(() => [
    ...this.capabilities.viewableTenants().map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1) })),
    {
      id: UNIFIED_TENANT,
      label: $localize`:@@files-tabUnified:Unified`,
      icon: 'buildings',
      description: $localize`:@@files-unifiedNote:Files of all tenants`,
    },
  ]);
  protected readonly activeTenant = computed(() =>
    this.facade.view() === 'unified' ? UNIFIED_TENANT : (this.facade.viewTenantId() ?? this.capabilities.homeTenantId),
  );

  constructor() {
    liveReload(FILES_AREA, () => this.facade.reload());
  }

  ngOnInit(): void {
    this.capabilities.load();
    this.openTenant(this.capabilities.homeTenantId);
  }

  protected openTenant(id: string | null): void {
    if (!id) return;

    if (id === UNIFIED_TENANT) this.facade.openView('unified');
    else this.facade.openView('tenant', id);
  }
}
