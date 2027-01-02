import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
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

import { ipsModeLabels, NETWORK_IPS_LABELS } from '../../labels/network-ips.labels';
import type { NetworkIpsMode } from '../../types/network-presets.types';

/** Dialog that turns IDS / IPS on. */
@Component({
  selector: 'decabill-network-ips-enable-modal',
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
  templateUrl: './network-ips-enable-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkIpsEnableModalComponent {
  readonly open = model(false);
  /** Mode that the service had before. */
  readonly currentMode = input.required<NetworkIpsMode>();
  readonly busy = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  readonly submitted = output<NetworkIpsMode>();

  protected readonly t = NETWORK_IPS_LABELS;
  protected readonly modes = ipsModeLabels();
  protected readonly mode = linkedSignal<boolean, NetworkIpsMode>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen || !previous ? untracked(this.currentMode) : previous.value),
  });
}
