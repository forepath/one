import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FpcScrollChevronsComponent } from '@forepath/shared/frontend/ui-components';

import { IdentityAuthLegalLinksComponent } from '../auth-legal-links/auth-legal-links.component';

/**
 * The bar at the bottom of the signed-in consoles' content with the legal links (`identity-auth-legal-links`), as
 * high as the sidebar's collapse row next to it. The links stay on one line at the end; when they don't fit, they
 * scroll sideways (`fpc-scroll-chevrons`).
 */
@Component({
  selector: 'identity-legal-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcScrollChevronsComponent, IdentityAuthLegalLinksComponent],
  templateUrl: './legal-bar.component.html',
  styleUrl: './legal-bar.component.scss',
})
export class IdentityLegalBarComponent {}
