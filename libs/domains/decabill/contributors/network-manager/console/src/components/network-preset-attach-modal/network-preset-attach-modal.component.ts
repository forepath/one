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
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_SERVICE_PRESETS_LABELS } from '../../labels/network-presets.labels';
import type { NetworkAvailablePreset, NetworkPresetKind } from '../../types/network-presets.types';

/** Dialog in which a service gets a preset. */
@Component({
  selector: 'decabill-network-preset-attach-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-preset-attach-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPresetAttachModalComponent {
  readonly open = model(false);
  readonly kind = input.required<NetworkPresetKind>();
  /** Presets that the service can get. */
  readonly presets = input.required<readonly NetworkAvailablePreset[]>();
  readonly busy = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  /** Id of the chosen preset. */
  readonly submitted = output<string>();

  protected readonly t = NETWORK_SERVICE_PRESETS_LABELS;
  /** The first preset is chosen each time the dialog opens. */
  protected readonly presetId = linkedSignal<boolean, string>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen ? (untracked(this.presets)[0]?.id ?? '') : (previous?.value ?? '')),
  });
  protected readonly selectedDescription = computed(
    () => this.presets().find((preset) => preset.id === this.presetId())?.description || null,
  );
}
