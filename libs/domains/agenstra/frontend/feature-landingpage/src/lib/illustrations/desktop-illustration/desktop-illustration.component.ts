import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

/** Desktop hero scene: connected agent managers, an agent's live activity and a terminal. */
@Component({
  selector: 'framework-portal-desktop-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './desktop-illustration.component.html',
  styleUrl: './desktop-illustration.component.scss',
})
export class DesktopIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly connections = [
    { name: 'Production', host: 'agents.example.com', state: 'Connected', color: 'success' as const, active: true },
    { name: 'Staging', host: 'staging.example.com', state: 'Connected', color: 'success' as const, active: false },
    { name: 'Workstation', host: 'localhost:3100', state: 'Offline', color: 'secondary' as const, active: false },
  ];
}
