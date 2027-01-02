import { ChangeDetectionStrategy, Component, input, linkedSignal, model, output, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { EnablePortOption } from '../../types/network-manager-tab.types';
import type { NetworkChangeRequest, NetworkManagerOverview } from '../../types/network-manager.types';
import { buildEnablePortOptions } from '../../utils/network-firewall.utils';

/** Dialog that asks which ports stay open when the firewall is enabled. */
@Component({
  selector: 'decabill-network-enable-firewall-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-enable-firewall-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkEnableFirewallModalComponent {
  readonly open = model(false);
  readonly overview = input.required<NetworkManagerOverview | null>();
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly title = $localize`:@@network-manager-enableFirewall:Enable firewall`;
  /** Ports of the moment in which the dialog opens. */
  protected readonly options = linkedSignal<boolean, EnablePortOption[]>({
    source: this.open,
    computation: (isOpen, previous) => {
      const overview = untracked(this.overview);

      return isOpen && overview ? buildEnablePortOptions(overview) : (previous?.value ?? []);
    },
  });

  protected choose(option: EnablePortOption, checked: boolean): void {
    if (option.locked) return;

    this.options.update((options) =>
      options.map((candidate) => (candidate === option ? { ...candidate, checked } : candidate)),
    );
  }

  protected submit(): void {
    this.submitted.emit({
      type: 'enableFirewall',
      ports: this.options()
        .filter((option) => option.checked && !option.locked)
        .map(({ port, protocol }) => ({ port, protocol })),
    });
    this.open.set(false);
  }
}
