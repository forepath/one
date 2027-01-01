import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, inject, PLATFORM_ID, signal, ChangeDetectionStrategy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterModule } from '@angular/router';
import {
  FpcButtonComponent,
  FpcLanguageSwitcherComponent,
  FpcSectionContainerComponent,
  FpcThemeSwitcherComponent,
  FpcTopBarComponent,
} from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT, LocaleService, type EnvironmentWithDocs } from '@forepath/shared/frontend/util-configuration';
import { NavigationNode } from '@forepath/shared/frontend/util-docs-parser';
import { ThemeService } from '@forepath/shared/frontend/util-theme';

import { DocsNavigationService } from '../../services';
import { DocsNavigationComponent } from '../docs-navigation/docs-navigation.component';
import { DocsSearchComponent } from '../docs-search/docs-search.component';

@Component({
  selector: 'framework-docs-layout',
  imports: [
    CommonModule,
    RouterModule,
    DocsNavigationComponent,
    DocsSearchComponent,
    FpcTopBarComponent,
    FpcSectionContainerComponent,
    FpcLanguageSwitcherComponent,
    FpcThemeSwitcherComponent,
    FpcButtonComponent,
  ],
  templateUrl: './docs-layout.component.html',
  styleUrl: './docs-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class DocsLayoutComponent {
  private readonly navigationService = inject(DocsNavigationService);
  private readonly platformId = inject(PLATFORM_ID);
  protected readonly isBrowser = isPlatformBrowser(this.platformId);
  protected readonly themeService = inject(ThemeService);
  protected readonly localeService = inject(LocaleService);
  protected readonly productName = inject<EnvironmentWithDocs>(ENVIRONMENT).application.productName;

  readonly languageSwitcherAriaLabel = $localize`:@@featureDocsLayout-languageSwitcherAriaLabel:Select language`;
  readonly toggleDarkModeTitle = $localize`:@@featureDocsLayout-darkModeTitle:Toggle dark mode`;
  readonly githubAriaLabel = $localize`:@@featureDocsLayout-githubAriaLabel:GitHub`;
  readonly githubTitle = $localize`:@@featureDocsLayout-githubTitle:View on GitHub`;
  readonly toggleNavAriaLabel = $localize`:@@featureDocsLayout-toggleNavAriaLabel:Toggle navigation`;

  /**
   * Get the base path (/docs) based on current route
   */
  getBasePath(): string {
    return '/docs';
  }

  /**
   * Navigation nodes
   */
  readonly navigationNodes = toSignal(this.navigationService.loadNavigation(), {
    initialValue: [] as NavigationNode[],
  });

  /**
   * Mobile menu visibility
   */
  readonly mobileMenuOpen = signal<boolean>(false);

  /**
   * Locales are served as separate builds, so switching requires a full document load. The fragment is dropped:
   * heading anchors are language-specific, so the other locale's page starts at the top.
   */
  onLocaleChange(localeCode: string | null): void {
    if (!localeCode || !isPlatformBrowser(this.platformId)) {
      return;
    }

    window.location.href = this.localeService.getLanguageSwitchUrl(localeCode).split('#')[0];
  }

  /**
   * Toggle mobile menu
   */
  toggleMobileMenu(): void {
    this.mobileMenuOpen.set(!this.mobileMenuOpen());
  }

  /**
   * Close mobile menu
   */
  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }
}
