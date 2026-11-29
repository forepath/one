import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT, environment } from '@forepath/decabill/frontend/util-configuration';
import { NgcCookieConsentService } from 'ngx-cookieconsent';

import { withRuntimeEnvironment } from './app.config';

describe('withRuntimeEnvironment', () => {
  function configure(cookieConsentEnabled: boolean) {
    const runtimeEnvironment = {
      ...environment,
      cookieConsent: { ...environment.cookieConsent, enabled: cookieConsentEnabled },
    };
    const config = withRuntimeEnvironment({ providers: [] }, runtimeEnvironment);

    TestBed.configureTestingModule({ providers: config.providers });

    return runtimeEnvironment;
  }

  it('provides the runtime environment', () => {
    const runtimeEnvironment = configure(false);

    expect(TestBed.inject(ENVIRONMENT)).toBe(runtimeEnvironment);
  });

  // The Agenstra and Forepath billing consoles enable cookie consent at runtime while the decabill
  // build-time environment disables it; the service must follow the runtime environment.
  it('provides the cookie consent service when the runtime environment enables it', () => {
    configure(true);

    expect(TestBed.inject(NgcCookieConsentService, null)).not.toBeNull();
  });

  it('omits the cookie consent service when the runtime environment disables it', () => {
    configure(false);

    expect(TestBed.inject(NgcCookieConsentService, null)).toBeNull();
  });
});
