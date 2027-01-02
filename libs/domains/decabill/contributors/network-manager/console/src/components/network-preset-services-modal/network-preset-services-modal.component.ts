import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  type FpcCheckPickerItem,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTruncateTitleDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { presetStateStates } from '../../labels/network-presets.labels';
import { NetworkPresetServicesFacade } from '../../state/network-preset-services/network-preset-services.facade';
import type { NetworkPresetAssignment } from '../../types/network-presets.types';
import type { NetworkPresetServicesOutcome } from '../../types/network-state.types';

/** Services of a preset with their state, and further services to apply it to. */
@Component({
  selector: 'decabill-network-preset-services-modal',
  imports: [
    CustomerSelectDirective,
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPresetServicesModalComponent {
  private readonly facade = inject(NetworkPresetServicesFacade);
  private readonly notify = inject(NOTIFY);

  readonly open = model(false);
  readonly presetId = input<string | null>(null);
  readonly adminMode = input(false, { transform: booleanAttribute });

  protected readonly states = presetStateStates();
  protected readonly t = {
    title: $localize`:@@network-manager-presetServices:Services of the preset`,
    assigned: $localize`:@@network-manager-presetAssigned:Applied to`,
    add: $localize`:@@network-manager-presetAssign:Apply to services`,
    customer: $localize`:@@network-manager-customer:Customer`,
    noServices: $localize`:@@network-manager-presetNoServices:There is no further service this preset can be applied to.`,
    halted: $localize`:@@network-manager-presetHalted:The rollout stopped at a service it could not be applied to. Your services after it wait until you go on.`,
    haltedAdmin: $localize`:@@network-manager-presetHaltedAdmin:The rollout stopped for customers with a service it could not be applied to. Their services after it wait until the customer or you go on; other customers are not affected.`,
    resume: $localize`:@@network-manager-presetResume:Go on`,
    resumed: $localize`:@@network-manager-presetResumed:The rollout goes on.`,
    apply: $localize`:@@network-manager-apply:Apply`,
  };

  protected readonly preset = toSignal(this.facade.preset$, { initialValue: null });
  protected readonly userId = toSignal(this.facade.userId$, { initialValue: '' });
  protected readonly choosesCustomer = toSignal(this.facade.choosesCustomer$, { initialValue: false });
  protected readonly canResume = toSignal(this.facade.canResume$, { initialValue: false });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  private readonly services = toSignal(this.facade.services$, { initialValue: [] });
  private readonly outcome = toSignal(this.facade.outcome$, { initialValue: null });
  protected readonly assignments = computed(() => this.preset()?.assignments ?? []);
  protected readonly serviceItems = computed<FpcCheckPickerItem[]>(() =>
    this.services().map(({ itemId, name, subscriptionNumber }) => ({
      id: itemId,
      label: name,
      hint: subscriptionNumber,
    })),
  );
  /** Services the preset is to be applied to. */
  protected readonly selected = signal<string[]>([]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.close());
    effect(() => {
      const presetId = this.open() ? this.presetId() : null;

      untracked(() => this.follow(presetId));
    });
    effect(() => {
      const outcome = this.outcome();

      if (outcome) untracked(() => this.finishChange(outcome));
    });
  }

  protected note(assignment: NetworkPresetAssignment): string | null {
    const count = Object.keys(assignment.overrides).length;

    return count > 0
      ? $localize`:@@network-manager-presetSwitchedCount:Switched on this server: ${count}:count:`
      : null;
  }

  protected chooseCustomer(userId: string): void {
    this.selected.set([]);
    this.facade.chooseCustomer(userId);
  }

  protected assign(): void {
    const chosen = this.services().filter((entry) => this.selected().includes(entry.itemId));

    if (chosen.length > 0) this.facade.assign(chosen);
  }

  protected resume(): void {
    this.facade.resume();
  }

  private follow(presetId: string | null): void {
    if (!presetId) {
      this.facade.close();

      return;
    }

    this.selected.set([]);
    this.facade.open(presetId, this.adminMode());
  }

  private finishChange(outcome: NetworkPresetServicesOutcome): void {
    this.facade.dismissOutcome();

    if (outcome.type === 'resumed') {
      this.notify.success(this.t.resumed);

      return;
    }

    this.selected.set([]);

    if (outcome.assigned > 0) {
      this.notify.success(
        $localize`:@@network-manager-presetAssignedCount:The preset is being applied to the chosen services.`,
      );
    }

    if (outcome.skipped > 0) {
      this.notify.warning(
        $localize`:@@network-manager-presetSkippedCount:Services left out because they have this or another IDS / IPS preset: ${outcome.skipped}:count:`,
      );
    }
  }
}
