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

/** Cloud scene: the managed console with usage figures and environments being provisioned. */
@Component({
  selector: 'framework-portal-cloud-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcProgressComponent,
    FpcSummaryCardComponent,
  ],
  templateUrl: './cloud-illustration.component.html',
  styleUrl: './cloud-illustration.component.scss',
})
export class CloudIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly environments = [
    {
      name: 'platform-api',
      meta: '3 agents, 4 vCPU, 8 GB',
      state: 'Running',
      color: 'success' as const,
      progress: null,
    },
    { name: 'web-app', meta: '2 agents, 2 vCPU, 4 GB', state: 'Running', color: 'success' as const, progress: null },
    {
      name: 'data-pipeline',
      meta: 'Provisioning workspace',
      state: 'Provisioning',
      color: 'primary' as const,
      progress: 64,
    },
    { name: 'docs', meta: 'Scaled to zero', state: 'Paused', color: 'secondary' as const, progress: null },
  ];
}
