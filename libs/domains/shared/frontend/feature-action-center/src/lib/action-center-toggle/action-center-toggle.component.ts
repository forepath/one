import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActionCenterFacade } from '@forepath/shared/frontend/data-access-action-center';
import { FpcBadgeComponent, FpcButtonComponent, fpcPlural } from '@forepath/shared/frontend/ui-components';

import { ACTION_CENTER_PANEL_ID } from '../action-center-panel/action-center-panel.component';

/**
 * Top-bar toggle of the action center: a chip like the meta chips with a light bulb, the number of open to-dos on its
 * corner.
 */
@Component({
  selector: 'shared-action-center-toggle',
  standalone: true,
  imports: [FpcBadgeComponent, FpcButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './action-center-toggle.component.html',
  styleUrl: './action-center-toggle.component.scss',
})
export class ActionCenterToggleComponent {
  private readonly facade = inject(ActionCenterFacade);
  private readonly locale = inject(LOCALE_ID);

  protected readonly panelId = ACTION_CENTER_PANEL_ID;
  protected readonly open = toSignal(this.facade.panelOpen$, { initialValue: false });
  protected readonly count = toSignal(this.facade.openCount$, { initialValue: 0 });
  /** Large numbers stay compact in the bar. */
  protected readonly countText = computed(() => (this.count() > 99 ? '99+' : String(this.count())));
  protected readonly title = computed(() =>
    this.count() > 0
      ? fpcPlural(
          this.count(),
          {
            one: $localize`:@@featureActionCenter-toggleTitleOne:To-dos: {count} open`,
            other: $localize`:@@featureActionCenter-toggleTitleOther:To-dos: {count} open`,
          },
          this.locale,
        )
      : $localize`:@@featureActionCenter-toggleTitleNone:To-dos: nothing open`,
  );

  protected toggle(): void {
    this.facade.togglePanel();
  }
}
