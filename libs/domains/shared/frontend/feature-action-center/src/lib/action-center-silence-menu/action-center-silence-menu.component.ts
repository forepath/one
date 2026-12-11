import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { ActionCenterSilenceAudience } from '@forepath/shared/frontend/data-access-action-center';
import {
  FpcButtonComponent,
  FpcDropdownComponent,
  FpcDropdownItemComponent,
} from '@forepath/shared/frontend/ui-components';

/** A silence choice: who it applies to and for how long (`null` = until removed). */
export interface ActionCenterSilenceChoice {
  audience: ActionCenterSilenceAudience;
  durationMs: number | null;
}

const DAY_MS = 86_400_000;

/**
 * Bell-slash menu of a stack or item: silence for oneself (until removed, a day, a week) and, for admins, for
 * everyone.
 */
@Component({
  selector: 'shared-action-center-silence-menu',
  standalone: true,
  imports: [FpcButtonComponent, FpcDropdownComponent, FpcDropdownItemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './action-center-silence-menu.component.html',
})
export class ActionCenterSilenceMenuComponent {
  readonly label = input.required<string>();
  readonly canSilenceForEveryone = input(false);
  readonly disabled = input(false);
  readonly silence = output<ActionCenterSilenceChoice>();

  protected readonly open = signal(false);
  protected readonly dayMs = DAY_MS;

  protected choose(audience: ActionCenterSilenceAudience, durationMs: number | null): void {
    this.open.set(false);
    this.silence.emit({ audience, durationMs });
  }
}
