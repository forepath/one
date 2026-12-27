import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcProgressComponent,
  FpcSummaryCardComponent,
} from '@forepath/shared/frontend/ui-components';

/** Network scene: servers in our cloud and in a customer account, linked by one private network. */
@Component({
  selector: 'framework-spirde-choice-illustration',
  standalone: true,
  imports: [
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcProgressComponent,
    FpcSummaryCardComponent,
    SharedAppIllustrationComponent,
  ],
  templateUrl: './choice-illustration.component.html',
  styleUrl: './choice-illustration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeChoiceIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly rows = [
    { name: 'web-01', meta: 'Falkenstein, our cloud', state: 'Connected', color: 'success' as const, progress: null },
    {
      name: 'db-01',
      meta: 'Frankfurt, your AWS account',
      state: 'Connected',
      color: 'success' as const,
      progress: null,
    },
    { name: 'edge-01', meta: 'Singapore, our cloud', state: 'Connected', color: 'success' as const, progress: null },
    { name: 'office', meta: 'External device, Herford', state: 'Connected', color: 'success' as const, progress: null },
  ];
}
