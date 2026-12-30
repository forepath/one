import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';
import { NEVER } from 'rxjs';

import { IdentityLegalBarComponent } from './legal-bar.component';

describe('IdentityLegalBarComponent', () => {
  let fixture: ComponentFixture<IdentityLegalBarComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [IdentityLegalBarComponent],
      providers: [
        {
          provide: IDENTITY_AUTH_ENVIRONMENT,
          useValue: {
            legalDisclosureUrl: 'https://example.com/legal/disclosure',
            termsUrl: 'https://example.com/legal/terms',
            privacyPolicyUrl: 'https://example.com/legal/privacy',
            statusUrl: 'https://status.example.com',
          },
        },
      ],
    });
    fixture = TestBed.createComponent(IdentityLegalBarComponent);
    fixture.detectChanges();
  });

  it('lists the configured links on one line', () => {
    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a'));

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://example.com/legal/disclosure',
      'https://example.com/legal/terms',
      'https://example.com/legal/privacy',
      'https://status.example.com',
    ]);
    expect(fixture.nativeElement.querySelector('.identity-auth-legal-links--single-line')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('fpc-scroll-chevrons')).not.toBeNull();
  });

  it('adds "Cookie Settings" last, only in apps with a cookie prompt', () => {
    expect(fixture.nativeElement.querySelector('nav button')).toBeNull();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [IdentityLegalBarComponent],
      providers: [
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: { statusUrl: 'https://status.example.com' } },
        { provide: NgcCookieConsentConfig, useValue: {} },
        { provide: NgcCookieConsentService, useValue: { popupClose$: NEVER } },
      ],
    });
    fixture = TestBed.createComponent(IdentityLegalBarComponent);
    fixture.detectChanges();

    const items = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('nav a, nav button'));

    expect(items.map((item) => item.textContent?.trim())).toEqual(['Status', 'Cookie Settings']);
  });
});
