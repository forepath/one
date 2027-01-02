import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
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
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { settlingText } from '../../labels/app-installation.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppInstallation } from '../../types/application-store.types';
import { placeOf } from '../../utils/app-store-targets.utils';

/** Removes an installation; deleting its data (volumes) needs the typed installation name. */
@Component({
  selector: 'decabill-app-installation-remove-modal',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './app-installation-remove-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallationRemoveModalComponent {
  private readonly facade = inject(AppInstallationsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly installation = input.required<AppInstallation>();
  readonly adminMode = input(false);
  readonly removed = output<void>();

  readonly t = {
    title: $localize`:@@application-store-removeTitle:Remove the application`,
    deleteData: $localize`:@@application-store-deleteData:Delete its data (volumes) as well`,
    deleteDataWarning: $localize`:@@application-store-deleteDataWarning:The data cannot be restored afterwards.`,
    remove: $localize`:@@application-store-removeAction:Remove`,
    deleteDataSwarm: $localize`:@@application-store-deleteDataWarningSwarm:The data cannot be restored afterwards. If a server does not answer, the removal fails and can be repeated later.`,
    started: $localize`:@@application-store-removeStarted:The application is being removed.`,
  };

  readonly settlingText = settlingText;
  readonly deleteData = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  confirm = '';

  constructor() {
    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        this.deleteData.set(false);
        this.confirm = '';
        this.error.set(null);
      });
    });
  }

  text(): string {
    const { name, swarm } = this.installation();

    if (swarm) {
      return $localize`:@@application-store-removeTextSwarm:${name}:name: is stopped and removed from the swarm, with its DNS records and web addresses. Its data stays on the servers unless you delete it. An application installed later under the same name continues with it; for that, note down its passwords first.`;
    }

    return $localize`:@@application-store-removeText:${name}:name: is stopped and removed from the server, with its DNS records and firewall openings. Its data is kept unless you delete it.`;
  }

  confirmLabel(): string {
    const name = this.installation().name;

    return $localize`:@@application-store-removeConfirm:Type ${name}:name: to confirm`;
  }

  remove(): void {
    const row = this.installation();

    this.busy.set(true);
    this.facade
      .remove(
        placeOf(row),
        row.id,
        this.deleteData() ? { deleteData: true, confirm: this.confirm.trim() } : {},
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.success(this.t.started);
          this.removed.emit();
          this.open.set(false);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }
}
