import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcBadgeComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

/**
 * Desktop update scene: the connection and channel, then the checks a release passes before it installs
 * (signed manifest, signature, version, checksum), as described in the native billing console docs.
 */
@Component({
  selector: 'framework-portal-desktop-update-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SharedAppIllustrationComponent,
    FpcBadgeComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListItemComponent,
  ],
  templateUrl: './desktop-update-illustration.component.html',
})
export class DesktopUpdateIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly facts = [
    { icon: 'bi-hdd-network', title: 'Server', value: 'billing.example.com, your roles and permissions' },
    { icon: 'bi-broadcast', title: 'Update channel', value: 'Stable, checked every six hours' },
    { icon: 'bi-box-seam', title: 'Installed version', value: '5.7.0' },
  ];

  protected readonly checks = [
    { title: 'Release manifest downloaded', note: 'Stable channel, Linux x64' },
    { title: 'Signature verified', note: 'Against the release keys built into the app' },
    { title: 'Newer than the installed version', note: '5.7.0 to 5.7.1' },
    { title: 'Checksum and size match', note: 'SHA-256 from the signed manifest' },
  ];
}
