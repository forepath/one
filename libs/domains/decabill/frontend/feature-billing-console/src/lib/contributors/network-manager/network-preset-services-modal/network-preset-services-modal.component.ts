import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTruncateTitleDirective,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';
import { filter, interval } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { NETWORK_PRESETS_POLL_MS } from '../network-manager.constants';
import { networkErrorMessage, presetStateStates } from '../network-presets.labels';
import { NetworkPresetsService } from '../network-presets.service';
import type { NetworkPresetAssignment, NetworkPresetDetail, NetworkPresetService } from '../network-presets.types';

/** Services of a preset with their state, and further services to apply it to. */
@Component({
  selector: 'framework-network-preset-services-modal',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTruncateTitleDirective,
  ],
  templateUrl: './network-preset-services-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkPresetServicesModalComponent {
  private readonly service = inject(NetworkPresetsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly presetId = input<string | null>(null);
  readonly adminMode = input(false, { transform: booleanAttribute });
  readonly changed = output<void>();

  readonly states = presetStateStates();
  readonly t = {
    title: $localize`:@@featureNetworkManager-presetServices:Services of the preset`,
    assigned: $localize`:@@featureNetworkManager-presetAssigned:Applied to`,
    add: $localize`:@@featureNetworkManager-presetAssign:Apply to services`,
    customer: $localize`:@@featureNetworkManager-customer:Customer`,
    noServices: $localize`:@@featureNetworkManager-presetNoServices:There is no further service this preset can be applied to.`,
    halted: $localize`:@@featureNetworkManager-presetHalted:The rollout stopped at a service it could not be applied to. Your services after it wait until you go on.`,
    haltedAdmin: $localize`:@@featureNetworkManager-presetHaltedAdmin:The rollout stopped for customers with a service it could not be applied to. Their services after it wait until the customer or you go on; other customers are not affected.`,
    resume: $localize`:@@featureNetworkManager-presetResume:Go on`,
    resumed: $localize`:@@featureNetworkManager-presetResumed:The rollout goes on.`,
    apply: $localize`:@@featureNetworkManager-apply:Apply`,
  };

  readonly preset = signal<NetworkPresetDetail | null>(null);
  readonly services = signal<NetworkPresetService[]>([]);
  readonly selected = signal<string[]>([]);
  readonly userId = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly assignments = computed(() => this.preset()?.assignments ?? []);
  /** Provided presets fit every customer: admins choose whose services to add. */
  readonly choosesCustomer = computed(() => this.adminMode() && !!this.preset() && this.preset()?.userId === null);
  readonly canResume = computed(
    () => this.preset()?.rolloutState === 'halted' || this.assignments().some((row) => row.state === 'failed'),
  );
  readonly serviceItems = computed<FpcCheckPickerItem[]>(() => {
    const presetId = this.presetId();

    return this.services()
      .filter((entry) => !presetId || !entry.presetIds.includes(presetId))
      .map((entry) => ({ id: entry.itemId, label: entry.name, hint: entry.subscriptionNumber }));
  });

  constructor() {
    effect(() => {
      if (!this.open() || !this.presetId()) return;

      untracked(() => {
        this.preset.set(null);
        this.services.set([]);
        this.selected.set([]);
        this.userId.set('');
        this.error.set(null);
        this.load(true);
      });
    });
    interval(NETWORK_PRESETS_POLL_MS)
      .pipe(
        filter(
          () =>
            this.open() &&
            !this.busy() &&
            (this.adminMode() || this.preset()?.rolloutState !== 'halted') &&
            this.assignments().some((row) => row.state === 'pending'),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.load(false));
  }

  note(assignment: NetworkPresetAssignment): string | null {
    const count = Object.keys(assignment.overrides).length;

    return count > 0
      ? $localize`:@@featureNetworkManager-presetSwitchedCount:Switched on this server: ${count}:count:`
      : null;
  }

  chooseCustomer(userId: string): void {
    this.userId.set(userId);
    this.services.set([]);
    this.selected.set([]);

    if (userId) this.loadServices(userId);
  }

  assign(): void {
    const presetId = this.presetId();
    const chosen = this.services().filter((entry) => this.selected().includes(entry.itemId));

    if (!presetId || chosen.length === 0) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .assignPreset(presetId, chosen, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ assigned, skipped }) => {
          this.busy.set(false);
          this.selected.set([]);

          if (assigned > 0) {
            this.notify.success(
              $localize`:@@featureNetworkManager-presetAssignedCount:The preset is being applied to the chosen services.`,
            );
          }

          if (skipped > 0) {
            this.notify.warning(
              $localize`:@@featureNetworkManager-presetSkippedCount:Services left out because they have this or another IDS / IPS preset: ${skipped}:count:`,
            );
          }

          this.load(true);
          this.changed.emit();
        },
        error: (error: unknown) => this.fail(error),
      });
  }

  resume(): void {
    const presetId = this.presetId();

    if (!presetId) return;

    this.busy.set(true);
    this.error.set(null);
    this.service
      .resumeRollout(presetId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notify.success(this.t.resumed);
          this.load(false);
          this.changed.emit();
        },
        error: (error: unknown) => this.fail(error),
      });
  }

  private load(withServices: boolean): void {
    const presetId = this.presetId();

    if (!presetId) return;

    this.service
      .preset(presetId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preset) => {
          // An answer for a preset that is no longer open.
          if (preset.id !== this.presetId()) return;

          this.preset.set(preset);

          if (!withServices) return;

          const userId = this.adminMode() ? (preset.userId ?? this.userId()) : undefined;

          if (userId !== '') this.loadServices(userId);
        },
        error: (error: unknown) => this.error.set(networkErrorMessage(error)),
      });
  }

  private loadServices(userId: string | undefined): void {
    this.service
      .services(this.adminMode(), userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => this.services.set(services),
        error: (error: unknown) => this.error.set(networkErrorMessage(error)),
      });
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.error.set(networkErrorMessage(error));
  }
}
