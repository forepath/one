import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  type WritableSignal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AddonsFacade,
  ScriptsFacade,
  ScriptsService,
  ServiceTypesService,
  type AddonResponse,
  type OsImage,
  type ChildAddonLink,
  type ScriptResponse,
  type ScriptProvisioningMode,
  type CreateScriptDto,
  type IntegratedStackChildAddons,
  type UpdateScriptDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcLabelComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcFormSwitchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, firstValueFrom, of, skip, switchMap, take } from 'rxjs';

import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { getUnavailableLabel } from '../billing-status-labels';
import { MonacoEditorWrapperComponent } from '../monaco-editor-wrapper/monaco-editor-wrapper.component';
import { optionalNumberInput } from '../optional-number-input.util';
import {
  type ChildAddonSelection,
  childAddonSelectionOf,
  childAddonSelectionPayload,
  emptyChildAddonSelection,
} from '../shared/child-addons-picker/child-addon-selection';
import {
  CHILD_ADDON_DECLARED_BY_MODULE,
  ChildAddonsPickerComponent,
} from '../shared/child-addons-picker/child-addons-picker.component';
import { DB_DL_DELETE, dbBulkSummary, dbCopyIdItem, type DbBulkResult, DB_DL_EDIT } from '../shared/data-list';
import {
  loadMergedOsImageCatalog,
  OsImagePatternsFieldComponent,
  osImagePatternsFromInput,
  osImagePatternsInputError,
  osImagePatternsLabel,
  osImagePatternsToInput,
} from '../shared/os-image-patterns-field/os-image-patterns-field.component';
import { activeState } from '../shared/table-states';

interface EnvVariableFormRow {
  key: string;
  label: string;
  description: string;
  showInOrderForm: boolean;
  defaultValue: string;
  useRandomDefault: boolean;
  randomDefaultLength: number;
  randomDefaultSpecialChars: boolean;
}

type ScriptForm = CreateScriptDto & {
  environmentVariableRows: EnvVariableFormRow[];
  /** Admin-managed child addons. */
  childAddons: ChildAddonSelection;
  /** Free-form "Compatible operating systems" input (empty = every image). */
  compatibleOsImagesText: string;
};

type ScriptEditForm = UpdateScriptDto & {
  id: string;
  environmentVariableRows: EnvVariableFormRow[];
  /** Admin-managed child addons (module-declared children are not part of it). */
  childAddons: ChildAddonSelection;
  /** Children declared by the template's code module (read-only). */
  declaredChildAddons: ChildAddonLink[];
  /** Free-form "Compatible operating systems" input (empty = every image). */
  compatibleOsImagesText: string;
};

const DEFAULT_COMPOSE_TEMPLATE = `services:
  app:
    image: {{DOCKER_IMAGE}}
    container_name: custom-app
    restart: unless-stopped
    ports:
      - "{{HOST_PORT}}:{{CONTAINER_PORT}}"
    environment: {}
`;
const DEFAULT_USER_DATA_TEMPLATE = `#!/bin/bash
set -euo pipefail

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/custom-app-provisioning.log
}

log "Provisioning {{HOSTNAME}} ({{FQDN}})"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y openssh-server ca-certificates curl

mkdir -p /root/.ssh
echo "{{SSH_PUBLIC_KEY}}" > /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys

curl -fsSL https://get.docker.com | sh
systemctl enable docker
systemctl start docker

mkdir -p {{WORK_DIR}}
cat > {{WORK_DIR}}/docker-compose.yaml <<'EOF'
services:
  app:
    image: {{DOCKER_IMAGE}}
    container_name: custom-app
    restart: unless-stopped
    ports:
      - "{{HOST_PORT}}:{{CONTAINER_PORT}}"
    environment: {}
EOF

cd {{WORK_DIR}}
docker compose up -d

log "Provisioning completed"
`;
const PROVISIONING_MODE_OPTIONS: Array<{ value: ScriptProvisioningMode; label: string }> = [
  { value: 'simple', label: $localize`:@@featureScripts-modeSimple:Simple (single Docker image)` },
  { value: 'compose-template', label: $localize`:@@featureScripts-modeCompose:Docker Compose template` },
  {
    value: 'user-data-template',
    label: $localize`:@@featureScripts-modeUserData:Full cloud-init user-data`,
  },
];
const MIN_RANDOM_DEFAULT_LENGTH = 21;

@Component({
  selector: 'framework-billing-scripts-page',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    CommonModule,
    FormsModule,
    MonacoEditorWrapperComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcLabelComponent,
    FpcConfirmDialogComponent,
    FpcFormSwitchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    ChildAddonsPickerComponent,
    OsImagePatternsFieldComponent,
  ],
  templateUrl: './scripts-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './scripts-page.component.scss',
})
export class ScriptsPageComponent implements OnInit {
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteConfirmModalOpen = signal(false);

  readonly pageTitle = $localize`:@@featureScripts-title:Scripts`;
  readonly addConfigAriaLabel = $localize`:@@featureScripts-add:Add script`;
  readonly searchPlaceholder = $localize`:@@featureScripts-searchPlaceholder:Search scripts`;

  private readonly facade = inject(ScriptsFacade);
  private readonly scriptsService = inject(ScriptsService);
  private readonly addonsFacade = inject(AddonsFacade);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly destroyRef = inject(DestroyRef);

  /** Known OS images (union of the catalogs of all providers with OS image support) for the preview. */
  readonly osImageCatalog = signal<OsImage[]>([]);
  readonly osImageCatalogLoading = signal(false);
  private osImageCatalogRequested = false;
  readonly osImagePatternsLabel = osImagePatternsLabel;

  readonly declaredByModuleHint = CHILD_ADDON_DECLARED_BY_MODULE;
  readonly integratedStacksDeclaredHint = $localize`:@@featureScripts-stackDeclaredByExternalModule:Declared by the externally loaded stack module`;

  /** Active catalog addons offered as child addons. */
  readonly activeAddons = toSignal(this.addonsFacade.getActiveAddons$(), { initialValue: [] as AddonResponse[] });
  readonly integratedStacks = signal<IntegratedStackChildAddons[]>([]);
  /** Edited child addon selection per integrated stack key. */
  readonly integratedStackSelections = signal<Record<string, ChildAddonSelection>>({});
  readonly integratedStacksLoading = signal(false);
  readonly integratedStacksError = signal<string | null>(null);
  readonly savingIntegratedStackKey = signal<string | null>(null);
  readonly integratedStackResult = signal<DbBulkResult | null>(null);

  readonly searchQuery = signal('');
  readonly searchQuery$ = toObservable(this.searchQuery);
  readonly scripts = toSignal(this.facade.getScripts$(), {
    initialValue: [] as ScriptResponse[],
  });
  readonly loading$ = this.facade.getScriptsLoading$();
  readonly loadingAny$ = this.facade.getScriptsLoadingAny$();
  readonly error$ = this.facade.getScriptsError$();
  readonly creating$ = this.facade.getScriptsCreating$();
  readonly updating$ = this.facade.getScriptsUpdating$();
  readonly deleting$ = this.facade.getScriptsDeleting$();

  readonly provisioningModeOptions = PROVISIONING_MODE_OPTIONS;
  readonly templatePlaceholderHelp =
    'Placeholders: {{HOSTNAME}}, {{FQDN}}, {{WORK_DIR}}, {{SSH_PUBLIC_KEY}}, {{DOCKER_IMAGE}}, {{CONTAINER_PORT}}, {{HOST_PORT}}, {{env.VAR_KEY}}';

  readonly columns: FpcTableColumn<ScriptResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureScripts-colStatus:Status`,
      type: 'state',
      state: (config) => activeState(config.isActive),
    },
    {
      id: 'name',
      label: $localize`:@@featureScripts-colName:Script`,
      value: (config) => config.name,
      required: true,
      priority: 1,
    },
    {
      id: 'key',
      label: $localize`:@@featureAddons-colKey:Key`,
      value: (config) => this.configKeyLabel(config.key),
      mono: true,
      priority: 3,
    },
    {
      id: 'mode',
      label: $localize`:@@featureScripts-colMode:Mode`,
      value: (config) => this.provisioningModeLabel(config.provisioningMode ?? 'simple'),
      priority: 1,
    },
    {
      id: 'image',
      label: $localize`:@@featureScripts-colImage:Image`,
      value: (config) => this.configSummaryLabel(config),
      priority: 2,
    },
    {
      id: 'osImages',
      label: $localize`:@@featureScripts-colOsImages:Operating systems`,
      value: (config) => osImagePatternsLabel(config.compatibleOsImages),
      priority: 3,
    },
    {
      id: 'env',
      label: $localize`:@@featureScripts-colEnvVars:Env vars`,
      value: (config) => this.envVarCount(config),
      align: 'end',
      priority: 3,
    },
  ];

  readonly deleteLabel = DB_DL_DELETE;
  readonly activateLabel = $localize`:@@featureMeters-bulkActivate:Activate`;
  readonly deactivateLabel = $localize`:@@featureMeters-bulkDeactivate:Deactivate`;
  readonly bulkDeleteTitle = $localize`:@@featureScripts-bulkDeleteTitle:Delete scripts?`;

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly bulkResult = signal<DbBulkResult | null>(null);
  readonly selectedConfigs = computed(() => {
    const ids = new Set(this.selected());

    return this.scripts().filter((config) => ids.has(config.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureScripts-bulkDeleteMessage:${this.selectedConfigs().length}:count: selected scripts will be deleted. Scripts still used by service plans are reported and left as they are.`,
  );
  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  createForm: ScriptForm = this.getDefaultCreateForm();
  editForm: ScriptEditForm = this.getDefaultEditForm();
  configToDelete: ScriptResponse | null = null;

  ngOnInit(): void {
    this.facade.loadScripts();
    this.addonsFacade.loadAddons();
    this.loadIntegratedStacks();
    this.registerModalCloseWatchers();

    this.searchQuery$
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => {
        this.facade.loadScripts({ search: search.trim() || undefined });
      });
  }

  /** Reloads the configs with the current search (table toolbar refresh). */
  onRefresh(): void {
    this.facade.loadScripts({ search: this.searchQuery().trim() || undefined });
  }

  openCreateModal(): void {
    this.resetCreateForm();
    this.loadOsImageCatalog();
    this.openModalWithMonacoLayout(this.createModalOpen);
  }

  openEditModal(config: ScriptResponse): void {
    this.scriptsService
      .getScript(config.id)
      .pipe(take(1))
      .subscribe((detail) => {
        this.editForm = {
          id: detail.id,
          name: detail.name,
          description: detail.description ?? '',
          provisioningMode: detail.provisioningMode ?? 'simple',
          dockerImage: detail.dockerImage ?? '',
          containerPort: detail.containerPort,
          hostPort: detail.hostPort,
          workDir: detail.workDir,
          dockerComposeTemplate: detail.dockerComposeTemplate ?? '',
          userDataTemplate: detail.userDataTemplate ?? '',
          isActive: detail.isActive,
          childAddons: childAddonSelectionOf(detail),
          declaredChildAddons: [...(detail.declaredChildAddons ?? [])],
          compatibleOsImagesText: osImagePatternsToInput(detail.compatibleOsImages),
          environmentVariableRows: (detail.environmentVariables ?? []).map((row) => ({
            key: row.key,
            label: row.label,
            description: row.description ?? '',
            showInOrderForm: row.showInOrderForm,
            defaultValue: row.useRandomDefault ? '' : (detail.defaultValues?.[row.key] ?? ''),
            useRandomDefault: row.useRandomDefault === true,
            randomDefaultLength: row.randomDefaultLength ?? MIN_RANDOM_DEFAULT_LENGTH,
            randomDefaultSpecialChars: row.randomDefaultSpecialChars === true,
          })),
        };
        this.loadOsImageCatalog();
        showBillingModal(this.editModalOpen);
        this.scheduleMonacoLayout();
      });
  }

  openDeleteConfirm(config: ScriptResponse): void {
    this.configToDelete = config;
    showBillingModal(this.deleteConfirmModalOpen);
  }

  envVarCount(config: ScriptResponse): number {
    return config.environmentVariables?.length ?? 0;
  }

  onRowAction(config: ScriptResponse, action: string): void {
    if (action === 'edit') this.openEditModal(config);
    else if (action === 'delete') this.openDeleteConfirm(config);
    else if (action === 'copy-id') fpcCopyText(config.id);
  }

  /** Bulk Activate / Deactivate: one `updateScript` per config whose state changes (same call as Edit). */
  async setActiveSelected(isActive: boolean): Promise<void> {
    const configs = this.selectedConfigs().filter((config) => config.isActive !== isActive);

    if (configs.length === 0) return;

    const result = await fpcRunBulk(configs, (config) =>
      firstValueFrom(this.scriptsService.updateScript(config.id, { isActive })),
    );

    this.finishBulk(dbBulkSummary(result, (config) => config.name));
  }

  /** Bulk Delete: one `deleteScript` per config. */
  async deleteSelected(): Promise<void> {
    const configs = this.selectedConfigs();

    if (configs.length === 0) return;

    const result = await fpcRunBulk(configs, (config) => firstValueFrom(this.scriptsService.deleteScript(config.id)));

    this.finishBulk(dbBulkSummary(result, (config) => config.name));
  }

  private finishBulk(result: DbBulkResult): void {
    this.bulkResult.set(result);
    this.selected.set([]);
    this.facade.loadScripts({ search: this.searchQuery().trim() || undefined });
  }

  configKeyLabel(key: string | null | undefined): string {
    return key?.trim() || getUnavailableLabel();
  }

  provisioningModeLabel(mode: ScriptProvisioningMode | null | undefined): string {
    return this.provisioningModeOptions.find((option) => option.value === mode)?.label ?? mode ?? 'Simple';
  }

  isSimpleMode(form: { provisioningMode?: ScriptProvisioningMode }): boolean {
    return (form.provisioningMode ?? 'simple') === 'simple';
  }

  isComposeTemplateMode(form: { provisioningMode?: ScriptProvisioningMode }): boolean {
    return form.provisioningMode === 'compose-template';
  }

  isUserDataTemplateMode(form: { provisioningMode?: ScriptProvisioningMode }): boolean {
    return form.provisioningMode === 'user-data-template';
  }

  resetComposeTemplate(form: 'create' | 'edit'): void {
    if (form === 'create') {
      this.createForm.dockerComposeTemplate = DEFAULT_COMPOSE_TEMPLATE;
    } else {
      this.editForm.dockerComposeTemplate = DEFAULT_COMPOSE_TEMPLATE;
    }
  }

  resetUserDataTemplate(form: 'create' | 'edit'): void {
    if (form === 'create') {
      this.createForm.userDataTemplate = DEFAULT_USER_DATA_TEMPLATE;
    } else {
      this.editForm.userDataTemplate = DEFAULT_USER_DATA_TEMPLATE;
    }
  }

  onProvisioningModeChange(form: 'create' | 'edit'): void {
    const target = form === 'create' ? this.createForm : this.editForm;

    if (target.provisioningMode === 'compose-template' && !target.dockerComposeTemplate?.trim()) {
      target.dockerComposeTemplate = DEFAULT_COMPOSE_TEMPLATE;
    }

    if (target.provisioningMode === 'user-data-template' && !target.userDataTemplate?.trim()) {
      target.userDataTemplate = DEFAULT_USER_DATA_TEMPLATE;
    }

    setTimeout(() => window.dispatchEvent(new Event('resize')), 0);
  }

  configSummaryLabel(config: ScriptResponse): string {
    if (config.provisioningMode === 'user-data-template' || config.provisioningMode === 'compose-template') {
      return '';
    }

    return config.dockerImage?.trim() || $localize`:@@featureScripts-noImage:No image`;
  }

  addEnvVariable(form: 'create' | 'edit'): void {
    const row: EnvVariableFormRow = {
      key: '',
      label: '',
      description: '',
      showInOrderForm: false,
      defaultValue: '',
      useRandomDefault: false,
      randomDefaultLength: MIN_RANDOM_DEFAULT_LENGTH,
      randomDefaultSpecialChars: false,
    };

    if (form === 'create') {
      this.createForm.environmentVariableRows = [...this.createForm.environmentVariableRows, row];
    } else {
      this.editForm.environmentVariableRows = [...this.editForm.environmentVariableRows, row];
    }
  }

  removeEnvVariable(form: 'create' | 'edit', index: number): void {
    if (form === 'create') {
      const list = [...this.createForm.environmentVariableRows];

      list.splice(index, 1);
      this.createForm.environmentVariableRows = list;
    } else {
      const list = [...this.editForm.environmentVariableRows];

      list.splice(index, 1);
      this.editForm.environmentVariableRows = list;
    }
  }

  moveEnvVariable(form: 'create' | 'edit', index: number, direction: -1 | 1): void {
    const targetIndex = index + direction;

    if (form === 'create') {
      const list = [...this.createForm.environmentVariableRows];

      if (targetIndex < 0 || targetIndex >= list.length) return;

      [list[index], list[targetIndex]] = [list[targetIndex], list[index]];
      this.createForm.environmentVariableRows = list;
    } else {
      const list = [...this.editForm.environmentVariableRows];

      if (targetIndex < 0 || targetIndex >= list.length) return;

      [list[index], list[targetIndex]] = [list[targetIndex], list[index]];
      this.editForm.environmentVariableRows = list;
    }
  }

  onSubmitCreate(): void {
    if (!this.createForm.key?.trim() || !this.createForm.name?.trim() || !this.isCreateFormValid()) {
      return;
    }

    const { environmentVariables, defaultValues } = this.buildEnvPayload(this.createForm.environmentVariableRows);
    const childAddons = childAddonSelectionPayload(this.createForm.childAddons);

    this.facade.createScript({
      key: this.createForm.key.trim(),
      name: this.createForm.name.trim(),
      description: this.createForm.description?.trim() || undefined,
      provisioningMode: this.createForm.provisioningMode ?? 'simple',
      dockerImage: this.createForm.dockerImage?.trim() || undefined,
      containerPort: Number(this.createForm.containerPort) || 8080,
      hostPort: Number(this.createForm.hostPort) || 80,
      workDir: this.createForm.workDir?.trim() || '/opt/custom-app',
      dockerComposeTemplate: this.createForm.dockerComposeTemplate?.trim() || undefined,
      userDataTemplate: this.createForm.userDataTemplate?.trim() || undefined,
      environmentVariables,
      defaultValues,
      compatibleOsImages: osImagePatternsFromInput(this.createForm.compatibleOsImagesText),
      childAddonIds: childAddons.childAddonIds,
      mandatoryChildAddonIds: childAddons.mandatoryChildAddonIds,
      isActive: this.createForm.isActive ?? true,
    });
  }

  onSubmitEdit(): void {
    if (!this.editForm.id || !this.isEditFormValid()) return;

    const { environmentVariables, defaultValues } = this.buildEnvPayload(this.editForm.environmentVariableRows);
    const childAddons = childAddonSelectionPayload(this.editForm.childAddons, this.editForm.declaredChildAddons);

    this.facade.updateScript(this.editForm.id, {
      name: this.editForm.name,
      description: this.editForm.description,
      provisioningMode: this.editForm.provisioningMode,
      dockerImage: this.editForm.dockerImage,
      containerPort: optionalNumberInput(this.editForm.containerPort),
      hostPort: optionalNumberInput(this.editForm.hostPort),
      workDir: this.editForm.workDir,
      dockerComposeTemplate: this.editForm.dockerComposeTemplate?.trim() || null,
      userDataTemplate: this.editForm.userDataTemplate?.trim() || null,
      environmentVariables,
      defaultValues,
      compatibleOsImages: osImagePatternsFromInput(this.editForm.compatibleOsImagesText),
      childAddonIds: childAddons.childAddonIds,
      mandatoryChildAddonIds: childAddons.mandatoryChildAddonIds,
      isActive: this.editForm.isActive,
    });
  }

  /** Reloads the integrated stacks with their child addons (resets unsaved selections). */
  loadIntegratedStacks(): void {
    this.integratedStacksLoading.set(true);
    this.integratedStacksError.set(null);
    this.scriptsService
      .listIntegratedStacks()
      .pipe(take(1))
      .subscribe({
        next: (stacks) => {
          this.integratedStacks.set(stacks ?? []);
          this.integratedStackSelections.set(
            Object.fromEntries((stacks ?? []).map((stack) => [stack.key, childAddonSelectionOf(stack)])),
          );
          this.integratedStacksLoading.set(false);
        },
        error: (error: unknown) => {
          this.integratedStacksError.set(
            this.httpErrorMessage(
              error,
              $localize`:@@featureScripts-integratedStacksLoadFailed:Failed to load the integrated stacks.`,
            ),
          );
          this.integratedStacksLoading.set(false);
        },
      });
  }

  integratedStackSelection(key: string): ChildAddonSelection {
    return this.integratedStackSelections()[key] ?? emptyChildAddonSelection();
  }

  setIntegratedStackSelection(key: string, selection: ChildAddonSelection): void {
    this.integratedStackSelections.update((current) => ({ ...current, [key]: selection }));
  }

  /** Addons shown for a stack: all active ones when editable, only the declared ones otherwise. */
  integratedStackAddons(stack: IntegratedStackChildAddons): AddonResponse[] {
    if (stack.editable) {
      return this.activeAddons();
    }

    const declaredIds = new Set(stack.declaredChildAddons.map((link) => link.addonId));

    return this.activeAddons().filter((addon) => declaredIds.has(addon.id));
  }

  saveIntegratedStack(stack: IntegratedStackChildAddons): void {
    if (!stack.editable || this.savingIntegratedStackKey() !== null) return;

    const payload = childAddonSelectionPayload(this.integratedStackSelection(stack.key), stack.declaredChildAddons);

    this.savingIntegratedStackKey.set(stack.key);
    this.integratedStackResult.set(null);
    this.scriptsService
      .updateIntegratedStackChildAddons(stack.key, payload)
      .pipe(take(1))
      .subscribe({
        next: (updated) => {
          const next = updated ?? { ...stack, ...payload };

          this.integratedStacks.update((stacks) => stacks.map((entry) => (entry.key === next.key ? next : entry)));
          this.setIntegratedStackSelection(next.key, childAddonSelectionOf(next));
          this.savingIntegratedStackKey.set(null);
          this.integratedStackResult.set({
            tone: 'success',
            message: $localize`:@@featureScripts-integratedStackSaved:Child add-ons of ${stack.displayName}:name: saved.`,
          });
        },
        error: (error: unknown) => {
          this.savingIntegratedStackKey.set(null);
          this.integratedStackResult.set({
            tone: 'danger',
            message: this.httpErrorMessage(
              error,
              $localize`:@@featureScripts-integratedStackSaveFailed:Failed to save the child add-ons of ${stack.displayName}:name:.`,
            ),
          });
        },
      });
  }

  private httpErrorMessage(error: unknown, fallback: string): string {
    if (error && typeof error === 'object' && 'error' in error) {
      const body = (error as { error?: unknown }).error;

      if (typeof body === 'string' && body.trim()) {
        return body.trim();
      }

      if (body && typeof body === 'object' && 'message' in body) {
        const message = (body as { message?: unknown }).message;

        if (typeof message === 'string' && message.trim()) {
          return message.trim();
        }

        if (Array.isArray(message) && message.length > 0) {
          return message.map(String).join(', ');
        }
      }
    }

    return fallback;
  }

  confirmDelete(): void {
    if (!this.configToDelete) return;

    this.facade.deleteScript(this.configToDelete.id);
  }

  onEnvRandomDefaultChange(row: EnvVariableFormRow, checked: boolean): void {
    row.useRandomDefault = checked;

    if (checked) {
      row.defaultValue = '';
    }
  }

  readonly minRandomDefaultLength = MIN_RANDOM_DEFAULT_LENGTH;

  private buildEnvPayload(rows: EnvVariableFormRow[]): {
    environmentVariables: NonNullable<CreateScriptDto['environmentVariables']>;
    defaultValues: Record<string, string>;
  } {
    const environmentVariables: NonNullable<CreateScriptDto['environmentVariables']> = [];
    const defaultValues: Record<string, string> = {};

    for (const row of rows) {
      const key = row.key?.trim() ?? '';
      const label = row.label?.trim() ?? '';

      if (!key || !label) {
        continue;
      }

      environmentVariables.push({
        key,
        label,
        description: row.description?.trim() || undefined,
        showInOrderForm: row.showInOrderForm === true,
        ...(row.useRandomDefault
          ? {
              useRandomDefault: true,
              randomDefaultLength: Math.max(
                MIN_RANDOM_DEFAULT_LENGTH,
                Number(row.randomDefaultLength) || MIN_RANDOM_DEFAULT_LENGTH,
              ),
              randomDefaultSpecialChars: row.randomDefaultSpecialChars === true,
            }
          : {}),
      });

      if (!row.useRandomDefault) {
        const defaultValue = row.defaultValue?.trim();

        if (defaultValue) {
          defaultValues[key] = defaultValue;
        }
      }
    }

    return { environmentVariables, defaultValues };
  }

  private getDefaultCreateForm(): ScriptForm {
    return {
      key: '',
      name: '',
      description: '',
      provisioningMode: 'simple',
      dockerImage: '',
      containerPort: 8080,
      hostPort: 80,
      workDir: '/opt/custom-app',
      dockerComposeTemplate: '',
      userDataTemplate: '',
      isActive: true,
      environmentVariableRows: [],
      childAddons: emptyChildAddonSelection(),
      compatibleOsImagesText: '',
    };
  }

  private getDefaultEditForm(): ScriptEditForm {
    return {
      id: '',
      name: '',
      description: '',
      provisioningMode: 'simple',
      dockerImage: '',
      containerPort: 8080,
      hostPort: 80,
      workDir: '/opt/custom-app',
      dockerComposeTemplate: '',
      userDataTemplate: '',
      isActive: true,
      environmentVariableRows: [],
      childAddons: emptyChildAddonSelection(),
      declaredChildAddons: [],
      compatibleOsImagesText: '',
    };
  }

  private isCreateFormValid(): boolean {
    const mode = this.createForm.provisioningMode ?? 'simple';

    if (osImagePatternsInputError(this.createForm.compatibleOsImagesText) !== null) {
      return false;
    }

    if (mode === 'simple') {
      return Boolean(this.createForm.dockerImage?.trim());
    }

    if (mode === 'compose-template') {
      return Boolean(this.createForm.dockerComposeTemplate?.trim());
    }

    return Boolean(this.createForm.userDataTemplate?.trim());
  }

  private isEditFormValid(): boolean {
    const mode = this.editForm.provisioningMode ?? 'simple';

    if (osImagePatternsInputError(this.editForm.compatibleOsImagesText) !== null) {
      return false;
    }

    if (mode === 'simple') {
      return Boolean(this.editForm.dockerImage?.trim());
    }

    if (mode === 'compose-template') {
      return Boolean(this.editForm.dockerComposeTemplate?.trim());
    }

    return Boolean(this.editForm.userDataTemplate?.trim());
  }

  /** Loads the known OS images once (all providers with an OS image catalog). */
  private loadOsImageCatalog(): void {
    if (this.osImageCatalogRequested) {
      return;
    }

    this.osImageCatalogRequested = true;
    this.osImageCatalogLoading.set(true);
    this.serviceTypesService
      .getProviderDetails()
      .pipe(
        switchMap((providers) =>
          loadMergedOsImageCatalog(
            this.serviceTypesService,
            providers.filter((provider) => provider.supportsOsImageSelection === true).map((provider) => provider.id),
          ),
        ),
        catchError(() => of([] as OsImage[])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((catalog) => {
        this.osImageCatalog.set(catalog);
        this.osImageCatalogLoading.set(false);
      });
  }

  private resetCreateForm(): void {
    this.createForm = this.getDefaultCreateForm();
  }

  private resetEditForm(): void {
    this.editForm = this.getDefaultEditForm();
  }

  private openModalWithMonacoLayout(open: WritableSignal<boolean>): void {
    showBillingModal(open);
    this.scheduleMonacoLayout();
  }

  private scheduleMonacoLayout(): void {
    setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
  }

  private registerModalCloseWatchers(): void {
    watchBillingMutationModalClose({
      loading$: this.creating$,
      error$: this.error$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => this.resetCreateForm(),
    });
    watchBillingMutationModalClose({
      loading$: this.updating$,
      error$: this.error$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => this.resetEditForm(),
    });
    watchBillingMutationModalClose({
      loading$: this.deleting$,
      error$: this.error$,
      open: this.deleteConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.configToDelete = null;
      },
    });
  }
}
