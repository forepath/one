import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FpcBadgeComponent, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

/**
 * Current-workspace chip of the tickets / knowledge (Pages) / tasks boards: a quiet button whose badge (building icon +
 * workspace name) opens the workspace switch. The fill is the tertiary background shifted towards the emphasis colour
 * (darker in light mode, lighter in dark mode), no border, so it stands out on the tertiary page header in both
 * themes (user, 2026-10-29).
 */
@Component({
  selector: 'framework-workspace-chip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent, FpcButtonComponent],
  templateUrl: './workspace-chip.component.html',
  styleUrl: './workspace-chip.component.scss',
})
export class WorkspaceChipComponent {
  /** Display name of the current workspace. */
  readonly name = input.required<string>();
  /** Bootstrap icon of the badge; `buildings` for a combined view such as "All workspaces". */
  readonly icon = input('building');
  /** Tooltip of the chip (e.g. "Switch workspace"). */
  readonly title = input<string>('');
  /** The chip was clicked: open the workspace switch. */
  readonly switch = output<void>();
}
