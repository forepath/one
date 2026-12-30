/// <reference types="@angular/localize" />
import type { BaseEnvironment } from '@forepath/shared/frontend/util-configuration';
import { NgcCookieConsentConfig } from 'ngx-cookieconsent';

export function createCookieConsentConfig(environment: BaseEnvironment): NgcCookieConsentConfig {
  const settingsLabel = $localize`:@@utilCookieConsent-settings:Cookie Settings`;

  return {
    cookie: {
      domain: environment.cookieConsent.domain,
    },
    position: 'bottom-left',
    theme: 'classic',
    palette: {
      popup: {
        background: 'var(--bs-dark)',
      },
      button: {
        background: 'var(--bs-primary)',
        text: 'var(--bs-white)',
      },
    },
    type: 'opt-in',
    // The library always adds a floating revoke button to `opt-in` prompts; the "Cookie Settings" links
    // (`framework-cookie-settings-link`) replace it, so it gets an element that never shows.
    animateRevokable: false,
    revokeBtn: '<span hidden></span>',
    // The library's markup with a localized name, focusable from the "Cookie Settings" links.
    window: `<div role="dialog" tabindex="-1" aria-live="polite" aria-label="${settingsLabel}" aria-describedby="cookieconsent:desc" class="cc-window {{classes}}"><!--googleoff: all-->{{children}}<!--googleon: all--></div>`,
    // Real buttons (the library's are links without a target, which the keyboard can't press), named by their text.
    elements: {
      messagelink:
        '<span id="cookieconsent:desc" class="cc-message">{{message}} <a class="cc-link" href="{{href}}" target="_blank" rel="noopener">{{link}}</a></span>',
      allow: '<button type="button" class="cc-btn cc-allow">{{allow}}</button>',
      deny: '<button type="button" class="cc-btn cc-deny">{{deny}}</button>',
    },
    content: {
      message: $localize`:@@utilCookieConsent-message:This website uses cookies to ensure you get the best experience on our website.`,
      dismiss: $localize`:@@utilCookieConsent-dismiss:Got it!`,
      allow: $localize`:@@utilCookieConsent-allow:Accept`,
      deny: $localize`:@@utilCookieConsent-deny:Decline`,
      link: $localize`:@@utilCookieConsent-link:Learn more`,
      href: environment.cookieConsent.urls.privacyPolicy,
    },
  };
}
