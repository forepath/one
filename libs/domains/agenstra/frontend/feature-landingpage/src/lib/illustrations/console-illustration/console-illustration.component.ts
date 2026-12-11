import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

/** Hero scene: workspaces, their agents and an agent chat that runs tests and opens a PR. */
@Component({
  selector: 'framework-portal-console-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './console-illustration.component.html',
  styleUrl: './console-illustration.component.scss',
})
export class ConsoleIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly workspaces = [
    { name: 'platform-api', meta: '3 agents', active: true },
    { name: 'web-app', meta: '2 agents', active: false },
    { name: 'data-pipeline', meta: '1 agent', active: false },
    { name: 'docs', meta: 'No agents yet', active: false },
  ];

  protected readonly agents = [
    { name: 'builder', model: 'claude-opus-5-5', state: 'Running', color: 'success' as const, active: true },
    { name: 'reviewer', model: 'claude-sonnet-5-5', state: 'Idle', color: 'secondary' as const, active: false },
    { name: 'release', model: 'claude-haiku-5-5', state: 'Idle', color: 'secondary' as const, active: false },
  ];
}
