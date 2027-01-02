import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { UPDATE_MANAGER_LABELS, UPDATE_MANAGER_MANAGER_LABELS } from '../../labels/update-manager.labels';
import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import type { UpdateManagerPackagesRequest } from '../../types/update-manager-tab.types';
import type { UpdateManagerPackageManager } from '../../types/update-manager.types';
import { packageNamesValid, parsePackageNames } from '../../utils/update-manager-tab.utils';

/** Installs or removes packages whose names the person types. */
@Component({
  selector: 'decabill-update-manager-packages-dialog',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './update-manager-packages-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateManagerPackagesDialogComponent {
  private readonly facade = inject(UpdateManagerFacade);

  readonly open = model(false);
  /** A new request starts with an empty form. */
  readonly request = input<UpdateManagerPackagesRequest | null>(null);

  protected readonly labels = UPDATE_MANAGER_LABELS;
  protected readonly managerLabels = UPDATE_MANAGER_MANAGER_LABELS;

  private readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  private readonly activeRun = toSignal(this.facade.activeRun$, { initialValue: null });
  protected readonly taskRunning = computed(() => this.activeRun() != null);
  protected readonly mode = computed(() => this.request()?.mode ?? 'install');
  protected readonly managers = computed(() =>
    (this.overview()?.managers ?? []).filter(({ capabilities }) => capabilities[this.mode()]),
  );

  protected readonly manager = signal<UpdateManagerPackageManager>('apt');
  protected readonly text = signal('');
  private readonly names = computed(() => parsePackageNames(this.text()));
  protected readonly isValid = computed(() => packageNamesValid(this.names()));

  constructor() {
    effect(() => {
      const request = this.request();

      if (!request) return;

      this.manager.set(request.manager);
      this.text.set('');
    });
  }

  protected submit(): void {
    if (!this.isValid()) return;

    const kind = this.mode();
    const manager = this.manager();

    this.open.set(false);
    this.facade.startTask(`${kind}:${manager}`, { kind, manager, packages: this.names() });
  }
}
