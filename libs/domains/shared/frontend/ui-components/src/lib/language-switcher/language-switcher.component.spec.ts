import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { FpcLanguageSwitcherComponent } from './language-switcher.component';

describe('FpcLanguageSwitcherComponent', () => {
  const locales = [
    { code: 'en', label: 'English', href: '/en/' },
    { code: 'de', label: 'Deutsch', href: '/de/' },
  ];

  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });

    const fixture = TestBed.createComponent(FpcLanguageSwitcherComponent);

    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }

    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('.fpc-language-switcher__trigger button') as HTMLElement;

    return { fixture, trigger };
  }

  it('footer chip shows the icon and the current language, named by the aria label', () => {
    const { trigger } = render({ appearance: 'footer', locales, locale: 'de', ariaLabel: 'Language' });

    expect(trigger.querySelector('.bi-globe')).not.toBeNull();
    expect(trigger.querySelector('.fpc-language-switcher__label')?.textContent?.trim()).toBe('Deutsch');
    expect(trigger.getAttribute('aria-label')).toBe('Language: Deutsch');
    expect(trigger.getAttribute('title')).toBe('Language');
  });

  it('footer chip takes an explicit value and icon (currency picker)', () => {
    const { trigger } = render({
      appearance: 'footer',
      locales: [{ code: 'EUR', label: 'Euro (EUR)' }],
      locale: 'EUR',
      ariaLabel: 'Currency',
      triggerLabel: 'EUR',
      icon: 'bi-currency-exchange',
    });

    expect(trigger.querySelector('.bi-currency-exchange')).not.toBeNull();
    expect(trigger.querySelector('.bi-globe')).toBeNull();
    expect(trigger.querySelector('.fpc-language-switcher__label')?.textContent?.trim()).toBe('EUR');
    expect(trigger.getAttribute('aria-label')).toBe('Currency: EUR');
  });

  it('footer chip falls back to the aria label without a current option', () => {
    const { trigger } = render({ appearance: 'footer', locales, locale: 'fr', ariaLabel: 'Language' });

    expect(trigger.querySelector('.fpc-language-switcher__label')?.textContent?.trim()).toBe('Language');
    expect(trigger.getAttribute('aria-label')).toBe('Language');
  });

  it('locale options with href open as real links (landing footer full-page switch)', () => {
    const { fixture, trigger } = render({ appearance: 'footer', locales, locale: 'de', ariaLabel: 'Language' });

    trigger.click();
    fixture.detectChanges();

    const rows = Array.from(fixture.nativeElement.querySelectorAll('[role="menuitem"]')) as HTMLAnchorElement[];

    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/en/', '/de/']);
    expect(rows[1].getAttribute('aria-current')).toBe('true');
  });

  it('default appearance: icon chip with the upper-case code as a corner pill, named with the current language', () => {
    const { fixture, trigger } = render({ locales, locale: 'de', ariaLabel: 'Select language' });
    const host = fixture.nativeElement as HTMLElement;
    const code = trigger.querySelector('fpc-badge.fpc-language-switcher__code.fpc-top-bar__action-count');

    expect(trigger.querySelector('.bi-translate')).not.toBeNull();
    expect(code?.textContent?.trim()).toBe('DE');
    expect(code?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.fpc-language-switcher__trigger.fpc-top-bar__action--chip')).not.toBeNull();
    expect(trigger.getAttribute('aria-label')).toBe('Select language: Deutsch');
  });
});
