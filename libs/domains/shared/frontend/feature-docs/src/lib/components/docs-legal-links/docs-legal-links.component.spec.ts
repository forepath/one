import { DOCUMENT } from '@angular/common';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT, SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';
import { NgcCookieConsentConfig, NgcCookieConsentService } from 'ngx-cookieconsent';
import { NEVER } from 'rxjs';

import { DocsLegalLinksComponent } from './docs-legal-links.component';

const URLS = {
  legalDisclosure: 'https://agenstra.com/legal/disclosure',
  terms: 'https://agenstra.com/legal/terms',
  privacyPolicy: 'https://agenstra.com/legal/privacy',
};

function links(urls: object, baseHref = '/'): Array<[string | undefined, string | null]> {
  const base = TestBed.inject(DOCUMENT).createElement('base');

  base.setAttribute('href', baseHref);
  document.head.querySelector('base')?.remove();
  document.head.append(base);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DocsLegalLinksComponent],
    providers: [
      { provide: ENVIRONMENT, useValue: { cookieConsent: { urls }, docs: { contentRoot: 'agenstra' } } },
      { provide: SUPPORTED_LOCALES, useValue: ['en', 'de'] },
      { provide: LOCALE_ID, useValue: 'en' },
      { provide: NgcCookieConsentConfig, useValue: {} },
      { provide: NgcCookieConsentService, useValue: { popupClose$: NEVER } },
    ],
  });

  const fixture = TestBed.createComponent(DocsLegalLinksComponent);

  fixture.detectChanges();

  return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a')).map((link) => [
    link.textContent?.trim(),
    link.getAttribute('href'),
  ]);
}

describe('DocsLegalLinksComponent', () => {
  afterEach(() => document.head.querySelector('base')?.remove());

  it('links the legal pages in the language of the docs, and the status page', () => {
    expect(links({ ...URLS, status: 'https://status.forepath.io' }, '/de/')).toEqual([
      ['Legal Disclosure', 'https://agenstra.com/de/legal/disclosure'],
      ['Terms of Service', 'https://agenstra.com/de/legal/terms'],
      ['Privacy Policy', 'https://agenstra.com/de/legal/privacy'],
      ['Status', 'https://status.forepath.io'],
    ]);
  });

  it('leaves out what is not configured', () => {
    expect(links({ ...URLS, legalDisclosure: undefined }).map(([text]) => text)).toEqual([
      'Terms of Service',
      'Privacy Policy',
    ]);
  });

  it('ends with the cookie settings', () => {
    links(URLS);

    const fixture = TestBed.createComponent(DocsLegalLinksComponent);

    fixture.detectChanges();

    const last = (fixture.nativeElement as HTMLElement).querySelector('nav > :last-child');

    expect(last?.querySelector('button')?.textContent?.trim()).toBe('Cookie Settings');
  });
});
