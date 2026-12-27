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

/** Home scene: a managed server with its health and its applications. */
@Component({
  selector: 'framework-spirde-service-illustration',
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
  templateUrl: './service-illustration.component.html',
  styleUrl: './service-illustration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeServiceIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly rows = [
    {
      name: 'nextcloud',
      meta: 'cloud.example.com, HTTPS',
      state: 'Running',
      color: 'success' as const,
      progress: null,
    },
    {
      name: 'vaultwarden',
      meta: 'vault.example.com, HTTPS',
      state: 'Running',
      color: 'success' as const,
      progress: null,
    },
    { name: 'gitea', meta: 'Installing version 1.24', state: 'Installing', color: 'primary' as const, progress: 70 },
    {
      name: 'uptime-kuma',
      meta: 'status.example.com, HTTPS',
      state: 'Running',
      color: 'success' as const,
      progress: null,
    },
    {
      name: 'grafana',
      meta: 'metrics.example.com, HTTPS',
      state: 'Running',
      color: 'success' as const,
      progress: null,
    },
  ];
}
