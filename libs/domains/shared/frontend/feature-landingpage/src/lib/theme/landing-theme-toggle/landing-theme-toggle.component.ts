import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FpcThemeSwitcherComponent } from '@forepath/shared/frontend/ui-components';

import { LandingThemeService } from '../landing-theme.service';

/** Light / dark toggle for the landing page navigation (desktop bar and mobile menu). */
@Component({
  selector: 'shared-landing-theme-toggle',
  standalone: true,
  imports: [FpcThemeSwitcherComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shared-landing-theme-toggle' },
  templateUrl: './landing-theme-toggle.component.html',
  styleUrl: './landing-theme-toggle.component.scss',
})
export class LandingThemeToggleComponent {
  protected readonly theme = inject(LandingThemeService);
  protected readonly ariaLabel = $localize`:@@sharedFeatureLandingpageTheme-toggleAriaLabel:Toggle dark mode`;
}
