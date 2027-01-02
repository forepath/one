import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_LABELS } from '../../labels/network-manager.labels';
import type { NetworkRouteForm } from '../../types/network-manager-tab.types';
import type { NetworkChangeRequest, NetworkManagerOverview } from '../../types/network-manager.types';
import { unownedInterfaceNames } from '../../utils/network-format.utils';
import { emptyRouteForm, isRouteFormValid, routeInput } from '../../utils/network-rule-form.utils';

/** Dialog for a new route. */
@Component({
  selector: 'decabill-network-route-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-route-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkRouteModalComponent {
  readonly open = model(false);
  readonly overview = input.required<NetworkManagerOverview | null>();
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly title = NETWORK_LABELS.add.route;
  protected readonly interfaces = computed(() => unownedInterfaceNames(this.overview()));
  /** Starts empty each time the dialog opens; the fields write into it. */
  protected readonly form = linkedSignal<boolean, NetworkRouteForm>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen || !previous ? emptyRouteForm() : previous.value),
  });

  protected isValid(): boolean {
    return isRouteFormValid(this.form());
  }

  protected submit(): void {
    if (!this.isValid()) return;

    this.submitted.emit({ type: 'addRoute', route: routeInput(this.form()) });
    this.open.set(false);
  }
}
