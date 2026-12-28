import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';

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
});
