import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * "Made in Germany" label of the brand sites (header, next to the logo): the flag as three separate squares and two
 * lines of small text, without a surface or outline. The label is a fixed English term, so it is not translated.
 */
@Component({
  selector: 'fpc-made-in-badge',
  templateUrl: './made-in-badge.component.html',
  styleUrl: './made-in-badge.component.scss',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FpcMadeInBadgeComponent {}
