import { ChangeDetectionStrategy, Component } from '@angular/core';

import { PortalComparisonLayoutComponent } from '../shared/comparison-layout/comparison-layout.component';

import { CODEIUM_WINDSURF_COMPARISON_PAGE } from './codeium-windsurf.page';

@Component({
  selector: 'framework-portal-comparison-codeium-windsurf',
  standalone: true,
  imports: [PortalComparisonLayoutComponent],
  templateUrl: './codeium-windsurf.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalComparisonCodeiumWindsurfComponent {
  readonly page = CODEIUM_WINDSURF_COMPARISON_PAGE;
}
