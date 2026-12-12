import { ChangeDetectionStrategy, Component } from '@angular/core';

import { PortalComparisonLayoutComponent } from '../shared/comparison-layout/comparison-layout.component';

import { HOSTBILL_COMPARISON_PAGE } from './hostbill.page';

@Component({
  selector: 'framework-portal-comparison-hostbill',
  standalone: true,
  imports: [PortalComparisonLayoutComponent],
  templateUrl: './hostbill.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalComparisonHostbillComponent {
  readonly page = HOSTBILL_COMPARISON_PAGE;
}
