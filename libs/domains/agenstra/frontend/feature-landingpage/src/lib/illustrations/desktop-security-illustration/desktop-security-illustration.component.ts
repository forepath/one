import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';

/** Desktop security scene: an SSO-backed connection, its role and what that role may and may not do. */
@Component({
  selector: 'framework-portal-desktop-security-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent, FpcLaneHeaderComponent, FpcListComponent, FpcListItemComponent],
  styleUrl: './desktop-security-illustration.component.scss',
  templateUrl: './desktop-security-illustration.component.html',
})
export class DesktopSecurityIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly facts = [
    { icon: 'bi-person-badge', title: 'Signed in with company SSO', value: 'alex@example.com, role Developer' },
    {
      icon: 'bi-shield-lock',
      title: 'Encrypted connection',
      value: 'TLS 1.3 to agents.example.com, certificate verified',
    },
    { icon: 'bi-key', title: 'Secrets stay on the server', value: 'Nothing sensitive is stored on this device' },
  ];

  protected readonly permissions = [
    { title: 'View agents and runs', note: 'All workspaces you are a member of', allowed: true },
    { title: 'Chat with agents', note: 'platform-api, web-app', allowed: true },
    { title: 'Change environment secrets', note: 'Platform team only, through the web console', allowed: false },
    { title: 'Delete workspaces', note: 'Requires an administrator', allowed: false },
  ];
}
