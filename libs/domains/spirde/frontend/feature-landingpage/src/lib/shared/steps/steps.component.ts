import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterModule } from '@angular/router';

import type { SpirdeFeature } from '../feature-grid/feature-grid.component';

/** Numbered steps on a line, below each other on phones. */
@Component({
  selector: 'framework-spirde-steps',
  standalone: true,
  imports: [RouterModule],
  templateUrl: './steps.component.html',
  styleUrl: './steps.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeStepsComponent {
  readonly steps = input.required<readonly SpirdeFeature[]>();
}
