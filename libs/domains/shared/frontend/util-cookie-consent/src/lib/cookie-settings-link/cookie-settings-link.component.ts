import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { CookieSettingsService } from '../cookie-settings.service';

/**
 * "Cookie Settings" next to the legal links: reopens the cookie prompt. A button that looks like the links around it;
 * colour and size come from the host (style it like those links). Renders nothing in apps without a cookie prompt.
 */
@Component({
  selector: 'framework-cookie-settings-link',
  templateUrl: './cookie-settings-link.component.html',
  styleUrl: './cookie-settings-link.component.scss',
  host: { '[style.display]': "settings.available ? null : 'none'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class CookieSettingsLinkComponent {
  protected readonly settings = inject(CookieSettingsService);
}
