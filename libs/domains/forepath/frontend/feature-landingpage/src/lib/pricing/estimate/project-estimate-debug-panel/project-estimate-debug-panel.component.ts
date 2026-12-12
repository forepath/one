import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  PROJECT_ESTIMATOR_DEBUG_PRESETS,
  type ProjectEstimatorDebugPreset,
} from '@forepath/forepath/frontend/data-access-project-estimator';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

@Component({
  selector: 'framework-forepath-project-estimate-debug-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcButtonComponent],
  styleUrl: './project-estimate-debug-panel.component.scss',
  templateUrl: './project-estimate-debug-panel.component.html',
})
export class ForepathProjectEstimateDebugPanelComponent {
  readonly presets = PROJECT_ESTIMATOR_DEBUG_PRESETS;
  readonly activePreset = input<ProjectEstimatorDebugPreset | null>(null);
  readonly presetSelected = output<ProjectEstimatorDebugPreset>();
  readonly runInitialize = output<void>();
}
