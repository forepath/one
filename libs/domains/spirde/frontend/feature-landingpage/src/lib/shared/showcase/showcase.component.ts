import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Panel with copy on one side and a product scene that runs out of the other (`[visual]` slot). */
@Component({
  selector: 'framework-spirde-showcase',
  standalone: true,
  imports: [],
  templateUrl: './showcase.component.html',
  styleUrl: './showcase.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeShowcaseComponent {
  readonly heading = input.required<string>();
  readonly badge = input<string | null>(null);
  /** Scene on the left. */
  readonly reverse = input(false);
}
