import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import {
  FpcNotificationIndicatorComponent,
  FpcNotificationIndicatorKind,
} from '../notification-indicator/notification-indicator.component';

/**
 * Item inside `fpc-sidebar` (icon with the label next to it; icon only while the rail is collapsed). Renders an anchor when `href` is set and a button otherwise, so
 * routing stays with the consuming app (the library deliberately does not depend on
 * `@angular/router`).
 */
@Component({
  selector: 'fpc-sidebar-nav-item',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcNotificationIndicatorComponent],
  host: { class: 'fpc-sidebar-nav-item' },
  templateUrl: './sidebar-nav-item.component.html',
  styleUrl: './sidebar-nav-item.component.scss',
})
export class FpcSidebarNavItemComponent {
  /** Bootstrap icon name without the `bi-` prefix. */
  readonly icon = input.required<string>();
  readonly label = input('');
  readonly active = input(false);
  readonly disabled = input(false);
  readonly href = input<string | null>(null);
  /** Tooltip text; defaults to `label`. */
  readonly title = input<string | null>(null);
  readonly badge = input<FpcNotificationIndicatorKind | null>(null);
  readonly badgeAriaLabel = input<string | null>(null);

  readonly selected = output<void>();
}
