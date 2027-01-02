import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  computed,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { backupReasonText } from '../../labels/backup-errors.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { BackupTarget } from '../../types/backup-manager.types';

/** Tests the connection to a target from a service of its customer. */
@Component({
  selector: 'decabill-backup-target-test-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './backup-target-test-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupTargetTestModalComponent {
  private readonly facade = inject(BackupManagerFacade);

  readonly open = model(false);
  readonly target = input.required<BackupTarget>();
  readonly adminMode = input(false);
  /** The status of the target is a new one. */
  readonly tested = output<void>();

  readonly t = {
    test: $localize`:@@backup-manager-testTarget:Test connection`,
    testVia: $localize`:@@backup-manager-testVia:Test from this service`,
    testIntro: $localize`:@@backup-manager-testIntro:The server of the service writes a small file to the target, reads it back and deletes it.`,
    noServices: $localize`:@@backup-manager-noServices:There is no service with Backups to test from yet.`,
    testOk: $localize`:@@backup-manager-testOk:The connection works.`,
  };

  readonly services = toSignal(this.facade.value$('services'), { initialValue: null });
  private readonly servicesError = toSignal(this.facade.error$('services'), { initialValue: null });
  private readonly testError = signal<string | null>(null);
  readonly error = computed(() => this.testError() ?? this.servicesError());
  readonly isVerified = signal(false);
  readonly busy = toSignal(this.facade.busy$('testTarget'), { initialValue: false });
  testItemId = '';

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const { userId } = this.target();

      untracked(() => {
        this.testError.set(null);
        this.isVerified.set(false);
        this.testItemId = '';
        this.facade.load({ kind: 'services', userId, admin: this.adminMode() }, { reset: true });
      });
    });
    this.facade
      .loaded$('services')
      .pipe(takeUntilDestroyed())
      .subscribe((services) => (this.testItemId = services[0]?.subscriptionItemId ?? ''));
    this.facade
      .changed$('testTarget')
      .pipe(takeUntilDestroyed())
      .subscribe(({ status, lastError }) => {
        this.isVerified.set(status === 'verified');
        this.testError.set(status === 'failed' ? backupReasonText(lastError) : null);
        this.tested.emit();
      });
    this.facade
      .refused$('testTarget')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.testError.set(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('targetTest'));
  }

  test(): void {
    this.testError.set(null);
    this.isVerified.set(false);
    this.facade.change({
      kind: 'testTarget',
      targetId: this.target().id,
      subscriptionItemId: this.testItemId,
      admin: this.adminMode(),
    });
  }
}
