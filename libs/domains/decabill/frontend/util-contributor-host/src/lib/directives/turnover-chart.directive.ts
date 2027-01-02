import { Directive, inject, input, inputBinding, type OnInit, ViewContainerRef } from '@angular/core';

import { TURNOVER_CHART } from '../constants/profile-fields.tokens';
import type { TurnoverPartner } from '../types/turnover.types';

/**
 * What was invoiced in the last twelve months:
 * `<ng-container decabillTurnoverChart partner="customer" [partnerId]="userId()" />`.
 */
@Directive({ selector: 'ng-container[decabillTurnoverChart]' })
export class TurnoverChartDirective implements OnInit {
  private readonly component = inject(TURNOVER_CHART);
  private readonly container = inject(ViewContainerRef);

  readonly partner = input.required<TurnoverPartner>();
  /** Account of the customer or id of the supplier. */
  readonly partnerId = input.required<string>();
  /** A new value loads the figures again. */
  readonly reloadToken = input(0);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('partner', this.partner),
        inputBinding('partnerId', this.partnerId),
        inputBinding('reloadToken', this.reloadToken),
      ],
    });
  }
}
