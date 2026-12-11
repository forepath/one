import { ChangeDetectionStrategy, Component } from '@angular/core';

import { PortalComparisonLayoutComponent } from '../shared/comparison-layout/comparison-layout.component';

import { TABNINE_ENTERPRISE_COMPARISON_PAGE } from './tabnine-enterprise.page';

@Component({
  selector: 'framework-portal-comparison-tabnine-enterprise',
  standalone: true,
  imports: [PortalComparisonLayoutComponent],
  templateUrl: './tabnine-enterprise.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalComparisonTabnineEnterpriseComponent {
  readonly page = TABNINE_ENTERPRISE_COMPARISON_PAGE;
}
