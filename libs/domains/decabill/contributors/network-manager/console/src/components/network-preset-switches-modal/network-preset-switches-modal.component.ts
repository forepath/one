import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
  untracked,
} from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  type FpcCheckPickerItem,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_SERVICE_PRESETS_LABELS, presetIssueLabel } from '../../labels/network-presets.labels';
import type { NetworkServicePreset } from '../../types/network-presets.types';
import { listEnabledEntries, listPresetEntries } from '../../utils/network-service-presets.utils';

/** Dialog that switches single rules or protections of a preset for one service. */
@Component({
  selector: 'decabill-network-preset-switches-modal',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-preset-switches-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPresetSwitchesModalComponent {
  readonly open = model(false);
  readonly preset = input.required<NetworkServicePreset | null>();
  readonly writable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  /** Entries that are to be on. */
  readonly submitted = output<string[]>();

  protected readonly t = NETWORK_SERVICE_PRESETS_LABELS;
  protected readonly icon = computed(() => (this.preset()?.kind === 'ips' ? 'shield-check' : 'bricks'));
  /** One entry per rule or protection; what has no effect on this server says why. */
  protected readonly items = computed<FpcCheckPickerItem[]>(() => {
    const preset = this.preset();
    const issues = new Map((preset?.issues ?? []).map((issue) => [issue.ref, presetIssueLabel(issue.code)]));

    return listPresetEntries(preset).map(({ ref, label }) => ({ id: ref, label, hint: issues.get(ref) ?? null }));
  });
  /** What is on at the moment in which the dialog opens. */
  protected readonly switches = linkedSignal<boolean, string[]>({
    source: this.open,
    computation: (isOpen, previous) => {
      const preset = untracked(this.preset);

      return isOpen && preset ? listEnabledEntries(preset) : (previous?.value ?? []);
    },
  });
}
