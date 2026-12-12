import { ChangeDetectionStrategy, Component } from '@angular/core';

import { PortalComparisonLayoutComponent } from '../shared/comparison-layout/comparison-layout.component';

import { WHMCS_COMPARISON_PAGE } from './whmcs.page';

@Component({
  selector: 'framework-portal-comparison-whmcs',
  standalone: true,
  imports: [PortalComparisonLayoutComponent],
  templateUrl: './whmcs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalComparisonWhmcsComponent {
  readonly page = WHMCS_COMPARISON_PAGE;
}
