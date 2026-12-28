import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcSummaryCardComponent,
} from '@forepath/shared/frontend/ui-components';

/** Reseller scene: the plans of an own MSP, each with provider price and margin. */
@Component({
  selector: 'framework-spirde-reseller-illustration',
  standalone: true,
  imports: [
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcSummaryCardComponent,
    SharedAppIllustrationComponent,
  ],
  templateUrl: './reseller-illustration.component.html',
  styleUrl: './reseller-illustration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeResellerIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly rows = [
    {
      name: 'Managed server S',
      meta: 'Provider price 10.00, your price 13.00',
      state: 'Active',
      color: 'success' as const,
    },
    {
      name: 'Managed server M',
      meta: 'Provider price 20.00, your price 26.00',
      state: 'Active',
      color: 'success' as const,
    },
    {
      name: 'Management only',
      meta: "Server in the customer's own account",
      state: 'Active',
      color: 'success' as const,
    },
    {
      name: 'Managed server L',
      meta: 'Provider price 40.00, your price 52.00',
      state: 'Draft',
      color: 'secondary' as const,
    },
  ];
}
