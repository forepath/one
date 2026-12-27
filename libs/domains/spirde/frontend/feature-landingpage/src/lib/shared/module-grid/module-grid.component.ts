import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterModule } from '@angular/router';

import type { SpirdeFeature } from '../feature-grid/feature-grid.component';
import { SpirdeFeatureVisualComponent, type SpirdeVisualKind } from '../feature-visual/feature-visual.component';

export interface SpirdeModule extends SpirdeFeature {
  visual: SpirdeVisualKind;
  /** Feature of the add-on in the cloud builder (`?feature=`); none for what every server has. */
  addon?: string;
  /** Comes with every server. */
  included?: boolean;
  /** Takes two columns. */
  wide?: boolean;
}

/** Section with one drawn tile per module. Add-ons link to the cloud builder with the add-on already switched on. */
@Component({
  selector: 'framework-spirde-module-grid',
  standalone: true,
  imports: [RouterModule, SpirdeFeatureVisualComponent],
  templateUrl: './module-grid.component.html',
  styleUrl: './module-grid.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeModuleGridComponent {
  readonly sectionId = input.required<string>();
  readonly heading = input.required<string>();
  readonly lead = input<string | null>(null);
  readonly modules = input.required<readonly SpirdeModule[]>();
  readonly tinted = input(false);
  readonly columns = input<2 | 3 | 4>(3);
}
