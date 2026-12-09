import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { FpcBadgeComponent } from '../badge/badge.component';
import { FpcButtonComponent, FpcButtonSize, FpcButtonVariant } from '../button/button.component';
import { FpcDropdownComponent, FpcDropdownDirection } from '../dropdown/dropdown.component';
import { FpcDropdownItemComponent } from '../dropdown-item/dropdown-item.component';

export interface FpcLocaleOption {
  code: string;
  label: string;
  /** When set, the menu row navigates via full page load (landing locale switch). */
  href?: string;
}

export type FpcLanguageSwitcherSize = 'sm' | 'md' | 'lg';

export type FpcLanguageSwitcherAppearance = 'default' | 'footer';

/**
 * Locale picker built on `fpc-dropdown`.
 *
 * - `appearance="default"` (console / docs top bars): an icon chip like the panel toggles (`fpc-top-bar__action--chip`)
 *   with the uppercase locale code as a small pill on its top-right corner (`fpc-top-bar__action-count`).
 * - `appearance="footer"` (landings): soft dark chip (footer-listing style; overridable via `--fpc-lang-footer-btn-*`)
 *   with an icon (globe by default, `icon` to change it) + the current value (`triggerLabel`, else the label of the
 *   current option, e.g. `English`); `ariaLabel` names the control (title, and `Language: English` for screen
 *   readers); menu opens upward. The landing currency picker uses the same chip with its own icon and value.
 *
 * Optional `href` on locale options renders anchor menuitems for full-page locale navigation.
 * Otherwise the consuming app handles `(localeChange)` (reload, route change, runtime i18n).
 */
@Component({
  selector: 'fpc-language-switcher',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent, FpcButtonComponent, FpcDropdownComponent, FpcDropdownItemComponent],
  host: {
    class: 'fpc-language-switcher',
    '[class.fpc-language-switcher--footer]': 'appearance() === "footer"',
  },
  template: `
    <fpc-dropdown [disabled]="disabled()" [alignment]="menuAlignment()" [direction]="menuDirection()">
      <fpc-button
        fpcDropdownTrigger
        class="fpc-language-switcher__trigger"
        [class.fpc-top-bar__action--chip]="appearance() === 'default'"
        [variant]="triggerVariant()"
        [size]="buttonSize()"
        [btnClass]="triggerBtnClass()"
        [disabled]="disabled()"
        [ariaLabel]="triggerAriaLabel()"
        [title]="ariaLabel()"
      >
        @if (showIcon()) {
          <i class="bi" [class]="triggerIconClass()" aria-hidden="true"></i>
        }
        @if (appearance() === 'footer') {
          <span class="fpc-language-switcher__label">{{ resolvedTriggerLabel() }}</span>
        } @else {
          <fpc-badge
            class="fpc-language-switcher__code fpc-top-bar__action-count"
            [pill]="true"
            size="sm"
            color="primary"
            aria-hidden="true"
            >{{ currentCode() }}</fpc-badge
          >
        }
      </fpc-button>

      @for (option of locales(); track option.code) {
        <fpc-dropdown-item
          [active]="option.code === locale()"
          [href]="option.href ?? null"
          (selected)="selectLocale(option.code)"
        >
          {{ option.label }}
        </fpc-dropdown-item>
      }
    </fpc-dropdown>
  `,
  styleUrl: './language-switcher.component.scss',
})
export class FpcLanguageSwitcherComponent {
  readonly locales = input<readonly FpcLocaleOption[]>([]);
  readonly locale = model<string | null>(null);
  readonly size = input<FpcLanguageSwitcherSize>('sm');
  readonly appearance = input<FpcLanguageSwitcherAppearance>('default');
  readonly disabled = input(false);
  readonly showIcon = input(true);
  readonly ariaLabel = input('Language');
  /**
   * Visible trigger text for `appearance="footer"`; defaults to the label of the current option, then `ariaLabel`.
   */
  readonly triggerLabel = input<string | null>(null);
  /** Bootstrap icon class of the trigger (e.g. `bi-cash-coin` for a currency picker); default globe / translate. */
  readonly icon = input<string | null>(null);

  protected readonly buttonSize = computed<FpcButtonSize>(() => this.size());
  protected readonly triggerVariant = computed<FpcButtonVariant>(() =>
    this.appearance() === 'footer' ? 'dark' : 'link',
  );
  protected readonly menuDirection = computed<FpcDropdownDirection>(() =>
    this.appearance() === 'footer' ? 'up' : 'down',
  );
  protected readonly menuAlignment = computed(() => (this.appearance() === 'footer' ? 'start' : 'end'));
  protected readonly triggerBtnClass = computed(() => (this.appearance() === 'footer' ? 'dropdown-toggle' : null));
  protected readonly triggerIconClass = computed(
    () => this.icon() ?? (this.appearance() === 'footer' ? 'bi-globe' : 'bi-translate'),
  );
  protected readonly resolvedTriggerLabel = computed(
    () =>
      this.triggerLabel() ?? this.locales().find((option) => option.code === this.locale())?.label ?? this.ariaLabel(),
  );

  /** The control name with its current value (`Language: English`): the code pill is decorative. */
  protected readonly triggerAriaLabel = computed(() => {
    const name = this.ariaLabel();
    const value = this.resolvedTriggerLabel();

    return value !== name ? `${name}: ${value}` : name;
  });

  protected readonly currentCode = computed(() => {
    const code = this.locale() ?? this.locales()[0]?.code ?? '';

    return code.toUpperCase();
  });

  protected selectLocale(code: string): void {
    this.locale.set(code);
  }
}
