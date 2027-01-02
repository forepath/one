import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppRepositoriesFacade } from '../../state/app-repositories/app-repositories.facade';
import type { AppStoreRepository, RepositoryForm } from '../../types/application-store.types';

const emptyForm = (): RepositoryForm => ({
  name: '',
  url: '',
  ref: 'main',
  publicKeys: '',
  enabled: true,
  publicListing: false,
  publicApps: null,
});

/** Adds a template repository, or changes one. */
@Component({
  selector: 'decabill-app-repository-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './app-repository-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppRepositoryModalComponent {
  private readonly facade = inject(AppRepositoriesFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Null: a new one. */
  readonly repository = input<AppStoreRepository | null>(null);
  readonly saved = output<void>();

  readonly t = {
    add: $localize`:@@application-store-addRepository:Add repository`,
    edit: $localize`:@@application-store-editRepository:Edit repository`,
    details: $localize`:@@application-store-repositoryDetails:Repository`,
    name: $localize`:@@application-store-name:Name`,
    url: $localize`:@@application-store-repositoryUrl:Git URL`,
    urlHint: $localize`:@@application-store-repositoryUrlHint:https or SSH (git@host:path). SSH needs the SSH key of the environment.`,
    ref: $localize`:@@application-store-repositoryRef:Branch or tag`,
    keys: $localize`:@@application-store-repositoryKeys:Signing keys (Ed25519, PEM)`,
    keysHint: $localize`:@@application-store-repositoryKeysHint:The repository's index.yaml must be signed with one of these keys; unsigned or differently signed repositories are not fetched.`,
    keysFromSettings: $localize`:@@application-store-keysFromSettings:The keys of the default repository are set in the settings (Application Store).`,
    defaultFromSettings: $localize`:@@application-store-defaultFromSettings:URL and branch of the default repository are set in the settings (Application Store).`,
    enabled: $localize`:@@application-store-repositoryEnabled:Enabled`,
    publicList: $localize`:@@application-store-publicList:Public list`,
    publicListing: $localize`:@@application-store-publicListing:List the applications publicly, for example on a website`,
    publicAll: $localize`:@@application-store-publicAll:List every application`,
    publicApps: $localize`:@@application-store-publicApps:Listed applications`,
    save: $localize`:@@application-store-save:Save`,
    saved: $localize`:@@application-store-repositorySaved:The repository was saved.`,
  };
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  form = emptyForm();
  readonly appItems = computed<FpcCheckPickerItem[]>(() =>
    (this.repository()?.appNames ?? []).map((name) => ({ id: name, label: name })),
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.form = this.formOf(this.repository());
        this.error.set(null);
      });
    });
  }

  /** Switching to a selection starts with every app picked. */
  setPublicAll(all: boolean): void {
    this.form.publicApps = all ? null : (this.repository()?.appNames ?? []);
  }

  save(): void {
    const editing = this.repository();
    const request = editing
      ? this.facade.changeRepository(editing.id, {
          ...(editing.isDefault ? {} : { url: this.form.url.trim(), ref: this.form.ref.trim() }),
          ...(editing.keysFromSettings ? {} : { publicKeys: this.form.publicKeys }),
          enabled: this.form.enabled,
          publicListing: this.form.publicListing,
          publicApps: this.form.publicApps,
        })
      : this.facade.createRepository({
          name: this.form.name.trim(),
          url: this.form.url.trim(),
          ref: this.form.ref.trim(),
          publicKeys: this.form.publicKeys,
          enabled: this.form.enabled,
          publicListing: this.form.publicListing,
        });

    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.open.set(false);
        this.notify.success(this.t.saved);
        this.saved.emit();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(appStoreErrorMessage(error));
      },
    });
  }

  private formOf(row: AppStoreRepository | null): RepositoryForm {
    if (!row) return emptyForm();

    return {
      name: row.name,
      url: row.url,
      ref: row.ref,
      publicKeys: row.keysFromSettings ? '' : row.publicKeys,
      enabled: row.enabled,
      publicListing: row.publicListing,
      publicApps: row.publicApps,
    };
  }
}
