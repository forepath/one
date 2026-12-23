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
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { appStoreErrorMessage } from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppInstallation } from '../application-store.types';

/** Removes an installation; deleting its data (volumes) needs the typed installation name. */
@Component({
  selector: 'framework-app-installation-remove-modal',
  standalone: true,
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
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly installation = input.required<AppInstallation>();
  readonly adminMode = input(false);
  readonly removed = output<void>();

  readonly t = {
    title: $localize`:@@featureAppStore-removeTitle:Remove the application`,
    deleteData: $localize`:@@featureAppStore-deleteData:Delete its data (volumes) as well`,
    deleteDataWarning: $localize`:@@featureAppStore-deleteDataWarning:The data cannot be restored afterwards.`,
    cancel: $localize`:@@featureAppStore-cancel:Cancel`,
    remove: $localize`:@@featureAppStore-removeAction:Remove`,
    started: $localize`:@@featureAppStore-removeStarted:The application is being removed.`,
  };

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
    const name = this.installation().name;

    return $localize`:@@featureAppStore-removeText:${name}:name: is stopped and removed from the server, with its DNS records and firewall openings. Its data is kept unless you delete it.`;
  }

  confirmLabel(): string {
    const name = this.installation().name;

    return $localize`:@@featureAppStore-removeConfirm:Type ${name}:name: to confirm`;
  }

  remove(): void {
    const row = this.installation();

    this.busy.set(true);
    this.service
      .remove(
        row.subscriptionId,
        row.itemId,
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
