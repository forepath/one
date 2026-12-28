import { formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { BACKUPS_ADMIN_ROUTE_DATA_KEY } from '../backup-manager.constants';
import {
  backupErrorMessage,
  backupReasonText,
  targetAddress,
  targetTypeLabels,
  targetTypeText,
} from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type { BackupServiceRow, BackupTarget, BackupTargetType } from '../backup-manager.types';

import { isTargetFormComplete, targetConfig, targetCredentials, targetForm } from './backup-target-form.utils';

/** Where backups are stored: customers manage their own targets, admins those of a customer on their behalf. */
@Component({
  selector: 'framework-backup-targets-page',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    RouterLink,
  ],
  templateUrl: './backup-targets-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupTargetsPageComponent implements OnInit {
  private readonly service = inject(BackupManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[BACKUPS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly types = targetTypeLabels();
  readonly typeOptions = Object.entries(this.types) as Array<[BackupTargetType, string]>;
  readonly t = {
    title: $localize`:@@featureBackups-navTargets:Backup targets`,
    backToDashboard: $localize`:@@featureBackups-backToDashboard:Back to dashboard`,
    search: $localize`:@@featureBackups-search:Search`,
    empty: $localize`:@@featureBackups-noTargets:No backup targets yet. Backups start once there is one.`,
    customer: $localize`:@@featureBackups-customer:Customer`,
    colName: $localize`:@@featureBackups-name:Name`,
    colType: $localize`:@@featureBackups-type:Type`,
    colAddress: $localize`:@@featureBackups-address:Address`,
    colStatus: $localize`:@@featureBackups-connection:Connection`,
    colPlans: $localize`:@@featureBackups-plans:Plans`,
    colBackups: $localize`:@@featureBackups-navBackups:Backups`,
    default: $localize`:@@featureBackups-default:Default`,
    unverified: $localize`:@@featureBackups-targetUnverified:Not tested yet`,
    verified: $localize`:@@featureBackups-targetVerified:Works`,
    failed: $localize`:@@featureBackups-statusFailed:Failed`,
    create: $localize`:@@featureBackups-createTarget:Add backup target`,
    edit: $localize`:@@featureBackups-edit:Edit`,
    editTitle: $localize`:@@featureBackups-editTarget:Edit backup target`,
    test: $localize`:@@featureBackups-testTarget:Test connection`,
    makeDefault: $localize`:@@featureBackups-makeDefault:Use as default`,
    delete: $localize`:@@featureBackups-deleteTarget:Delete target`,
    deleteText: $localize`:@@featureBackups-deleteTargetText:The target and the list of its backups are removed here, so they can no longer be restored from the console. The data on the target itself stays.`,
    general: $localize`:@@featureBackups-general:General`,
    connection: $localize`:@@featureBackups-connection:Connection`,
    login: $localize`:@@featureBackups-login:Login`,
    isDefault: $localize`:@@featureBackups-useAsDefault:Default for new and unassigned plans`,
    ftpWarning: $localize`:@@featureBackups-ftpWarning:FTP sends the login data unencrypted. The backups themselves are always encrypted. Use SFTP or FTPS if the provider offers it.`,
    httpWarning: $localize`:@@featureBackups-httpWarning:This address is not encrypted (http). The login data can be read on the way. The backups themselves are always encrypted.`,
    endpoint: $localize`:@@featureBackups-endpoint:Endpoint (empty for AWS)`,
    region: $localize`:@@featureBackups-region:Region`,
    bucket: $localize`:@@featureBackups-bucket:Bucket`,
    pathStyle: $localize`:@@featureBackups-pathStyle:Bucket name in the path instead of the host name`,
    accessKeyId: $localize`:@@featureBackups-accessKeyId:Access key`,
    secretAccessKey: $localize`:@@featureBackups-secretAccessKey:Secret key`,
    host: $localize`:@@featureBackups-host:Server`,
    port: $localize`:@@featureBackups-port:Port`,
    username: $localize`:@@featureBackups-username:User name`,
    password: $localize`:@@featureBackups-password:Password`,
    method: $localize`:@@featureBackups-loginMethod:Sign in with`,
    key: $localize`:@@featureBackups-privateKey:Private key`,
    passphrase: $localize`:@@featureBackups-passphrase:Passphrase of the key`,
    folder: $localize`:@@featureBackups-restoreFolder:Folder`,
    implicitTls: $localize`:@@featureBackups-implicitTls:Encrypted from the start (implicit TLS, usually port 990)`,
    hostKeys: $localize`:@@featureBackups-hostKeys:Host keys`,
    hostKeysHint: $localize`:@@featureBackups-hostKeysHint:Leave empty to store the key of the server at the first connection. From then on only this key is accepted.`,
    fingerprints: $localize`:@@featureBackups-fingerprints:Stored host keys`,
    keepSecret: $localize`:@@featureBackups-keepSecret:Stored, leave empty to keep it`,
    testVia: $localize`:@@featureBackups-testVia:Test from this service`,
    testIntro: $localize`:@@featureBackups-testIntro:The server of the service writes a small file to the target, reads it back and deletes it.`,
    noServices: $localize`:@@featureBackups-noServices:There is no service with Backups to test from yet.`,
    testOk: $localize`:@@featureBackups-testOk:The connection works.`,
    cancel: $localize`:@@featureBackups-cancel:Cancel`,
    close: $localize`:@@featureBackups-close:Close`,
    save: $localize`:@@featureBackups-save:Save`,
    saved: $localize`:@@featureBackups-targetSaved:The backup target was saved.`,
    deleted: $localize`:@@featureBackups-targetDeleted:The backup target was deleted.`,
    defaultSet: $localize`:@@featureBackups-defaultSet:The default target was changed.`,
  };

  readonly rows = signal<BackupTarget[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly userId = signal('');
  readonly filtersOpen = signal(false);
  readonly selected = signal<BackupTarget | null>(null);
  readonly formOpen = signal(false);
  readonly formError = signal<string | null>(null);
  readonly deleteOpen = signal(false);
  readonly testOpen = signal(false);
  readonly testError = signal<string | null>(null);
  readonly testOk = signal(false);
  readonly services = signal<BackupServiceRow[] | null>(null);
  readonly busy = signal(false);
  form = targetForm(null);
  testItemId = '';

  readonly columns: FpcTableColumn<BackupTarget>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'type', label: this.t.colType, value: targetTypeText },
    { id: 'address', label: this.t.colAddress, value: (row) => targetAddress(row), priority: 2, mono: true },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.t[row.status],
      state: (row) => ({
        label:
          row.status === 'failed'
            ? `${this.t.failed}: ${backupReasonText(row.lastError)}`
            : row.status === 'verified' && row.lastVerifiedAt
              ? `${this.t.verified} (${formatDate(row.lastVerifiedAt, 'short', this.locale)})`
              : this.t[row.status],
        tone: row.status === 'failed' ? 'danger' : row.status === 'verified' ? 'success' : 'neutral',
      }),
    },
    { id: 'plans', label: this.t.colPlans, value: (row) => row.planCount, align: 'end', priority: 3 },
    { id: 'backups', label: this.t.colBackups, value: (row) => row.backupCount, align: 'end', priority: 3 },
  ];

  readonly rowMenu = (row: BackupTarget): FpcMenuItem[] => [
    { id: 'edit', label: this.t.edit, icon: 'pencil' },
    { id: 'test', label: this.t.test, icon: 'plug' },
    { id: 'default', label: this.t.makeDefault, icon: 'star', disabled: row.isDefault },
    { id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true },
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.service
      .targets(this.adminMode, this.userId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(rows);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(backupErrorMessage(error));
        },
      });
  }

  filterCustomer(userId: string): void {
    this.userId.set(userId);
    this.reload();
  }

  openForm(target: BackupTarget | null): void {
    this.selected.set(target);
    this.form = targetForm(target);

    if (!target) this.form.userId = this.userId();

    this.formError.set(null);
    this.formOpen.set(true);
  }

  onRowAction(row: BackupTarget, action: string): void {
    switch (action) {
      case 'edit':
        this.openForm(row);
        break;
      case 'test':
        this.openTest(row);
        break;
      case 'default':
        this.run(this.service.setDefaultTarget(row.id, this.adminMode), this.t.defaultSet);
        break;
      case 'delete':
        this.selected.set(row);
        this.deleteOpen.set(true);
        break;
    }
  }

  stored(key: string): boolean {
    return this.selected()?.storedCredentials.includes(key) ?? false;
  }

  secretPlaceholder(key: string): string {
    return this.stored(key) ? this.t.keepSecret : '';
  }

  isPlainHttp(): boolean {
    const address = this.form.type === 's3' ? this.form.endpoint : this.form.type === 'webdav' ? this.form.url : '';

    return /^http:/i.test(address.trim());
  }

  canSave(): boolean {
    return (
      isTargetFormComplete(this.form, this.selected()?.storedCredentials ?? []) &&
      (!this.adminMode || !!this.form.userId)
    );
  }

  save(): void {
    const target = this.selected();
    const { form } = this;
    const config = targetConfig(form);
    const credentials = targetCredentials(form);
    const name = form.name.trim();
    const request = target
      ? this.service.updateTarget(
          target.id,
          { name, config, ...(Object.keys(credentials).length > 0 ? { credentials } : {}) },
          this.adminMode,
        )
      : this.service.createTarget(
          {
            name,
            type: form.type,
            config,
            credentials,
            isDefault: form.isDefault,
            ...(this.adminMode ? { userId: form.userId } : {}),
          },
          this.adminMode,
        );

    this.busy.set(true);
    this.formError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.formOpen.set(false);
        this.notify.success(this.t.saved);
        this.reload();
        // A new or changed target is worth a test right away.
        this.openTest(saved);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.formError.set(backupErrorMessage(error));
      },
    });
  }

  confirmDelete(): void {
    const row = this.selected();

    this.deleteOpen.set(false);

    if (row) this.run(this.service.deleteTarget(row.id, this.adminMode), this.t.deleted);
  }

  openTest(row: BackupTarget): void {
    this.selected.set(row);
    this.testError.set(null);
    this.testOk.set(false);
    this.services.set(null);
    this.testItemId = '';
    this.testOpen.set(true);
    this.service
      .services(this.adminMode, row.userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => {
          this.services.set(services);
          this.testItemId = services[0]?.subscriptionItemId ?? '';
        },
        error: (error: unknown) => this.testError.set(backupErrorMessage(error)),
      });
  }

  test(): void {
    const row = this.selected();

    if (!row) return;

    this.busy.set(true);
    this.testError.set(null);
    this.testOk.set(false);
    this.service
      .testTarget(row.id, this.testItemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tested) => {
          this.busy.set(false);
          this.selected.set(tested);
          this.testOk.set(tested.status === 'verified');
          this.testError.set(tested.status === 'failed' ? backupReasonText(tested.lastError) : null);
          this.reload();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.testError.set(backupErrorMessage(error));
        },
      });
  }

  private run(request: Observable<unknown>, message: string): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notify.success(message);
        this.reload();
      },
      error: (error: unknown) => this.notify.error(backupErrorMessage(error)),
    });
  }
}
