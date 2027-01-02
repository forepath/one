import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type { AntivirusConfirmation } from '../../types/antivirus-tab.types';
import type { AntivirusSelection } from '../../types/antivirus.types';
import { AntivirusQuarantineComponent } from '../antivirus-quarantine/antivirus-quarantine.component';
import { AntivirusScanComponent } from '../antivirus-scan/antivirus-scan.component';
import { AntivirusScanDialogComponent } from '../antivirus-scan-dialog/antivirus-scan-dialog.component';
import { AntivirusScheduleComponent } from '../antivirus-schedule/antivirus-schedule.component';
import { AntivirusSidebarComponent } from '../antivirus-sidebar/antivirus-sidebar.component';
import { AntivirusStatusComponent } from '../antivirus-status/antivirus-status.component';

import { AntivirusTabStore } from './antivirus-tab.store';

/** Service tab: the list of sections, and the section that is open. */
@Component({
  selector: 'decabill-antivirus-tab',
  imports: [
    AntivirusQuarantineComponent,
    AntivirusScanComponent,
    AntivirusScanDialogComponent,
    AntivirusScheduleComponent,
    AntivirusSidebarComponent,
    AntivirusStatusComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
  ],
  providers: [AntivirusTabStore],
  templateUrl: './antivirus-tab.component.html',
  styleUrl: './antivirus-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusTabComponent {
  private readonly facade = inject(AntivirusFacade);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly selection = toSignal(this.facade.selection$, { initialValue: null });
  protected readonly sectionError = toSignal(this.facade.sectionError$, { initialValue: null });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  /** The details column shows once a section is open. */
  protected readonly isDetailsVisible = computed(
    () => this.overview()?.status.installed === true && this.selection() != null,
  );

  /** Mobile drawer; closed by default. Desktop always shows the sidebar via CSS. */
  protected readonly sidebarOpen = signal(false);
  protected readonly scanDialogOpen = signal(false);
  protected readonly confirmation = signal<AntivirusConfirmation | null>(null);
  protected readonly confirmOpen = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.clear());
    // Action results and failures are toasts (and land in the notification center).
    toastContributorFeedback({
      notify: inject(NOTIFY),
      destroyRef,
      error$: this.facade.actionError$,
      notice$: this.facade.notice$,
      clear: () => this.facade.clearNotice(),
    });

    const service = computed(() => [this.subscriptionId().trim(), this.itemId().trim(), this.adminMode()] as const, {
      equal: (a, b) => a.every((value, index) => value === b[index]),
    });

    effect(() => {
      const [subscriptionId, itemId, adminMode] = service();

      if (subscriptionId && itemId) untracked(() => this.facade.enter(subscriptionId, itemId, adminMode));
    });
  }

  protected open(selection: AntivirusSelection): void {
    this.facade.select(selection);
    this.sidebarOpen.set(false);
  }

  protected ask(confirmation: AntivirusConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  protected closeConfirmation(isConfirmed: boolean): void {
    const pending = this.confirmation();

    this.confirmOpen.set(false);
    this.confirmation.set(null);

    if (isConfirmed) pending?.run();
  }
}
