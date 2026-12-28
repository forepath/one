import { TestBed } from '@angular/core/testing';

import { MAP_PROVIDERS } from '../../locations/datacenter-map';

import { CLOUD_PROVIDER_LEGAL } from './provider-terms';
import { SpirdeProviderTermsComponent } from './provider-terms.component';

describe('SpirdeProviderTermsComponent', () => {
  it('covers every provider of the locations map', () => {
    expect(CLOUD_PROVIDER_LEGAL.map(({ id }) => id)).toEqual(MAP_PROVIDERS.map(({ id }) => id));
  });

  it.each(['terms', 'privacy'] as const)('links the %s documents of each provider', (documents) => {
    const fixture = TestBed.createComponent(SpirdeProviderTermsComponent);

    fixture.componentRef.setInput('documents', documents);
    fixture.detectChanges();

    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')].map((link) => link.href);

    expect(links).toEqual(CLOUD_PROVIDER_LEGAL.flatMap((provider) => provider[documents].map(({ url }) => url)));
    expect(links.every((url) => url.startsWith('https://'))).toBe(true);
  });
});
