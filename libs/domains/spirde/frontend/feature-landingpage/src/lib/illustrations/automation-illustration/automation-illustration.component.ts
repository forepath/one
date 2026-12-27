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

/** Automation scene: the routine work of a night, done by the platform. */
@Component({
  selector: 'framework-spirde-automation-illustration',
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
  templateUrl: './automation-illustration.component.html',
  styleUrl: './automation-illustration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeAutomationIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly rows = [
    {
      name: 'Security updates',
      meta: '7 packages installed at 03:00',
      state: 'Done',
      color: 'success' as const,
      progress: null,
    },
    { name: 'Virus scan', meta: '184,302 files checked', state: 'Clean', color: 'success' as const, progress: null },
    {
      name: 'Application update',
      meta: 'nextcloud, new version from the catalog',
      state: 'Running',
      color: 'primary' as const,
      progress: 60,
    },
    {
      name: 'Firewall change',
      meta: 'Connection confirmed, change kept',
      state: 'Applied',
      color: 'success' as const,
      progress: null,
    },
  ];
}
