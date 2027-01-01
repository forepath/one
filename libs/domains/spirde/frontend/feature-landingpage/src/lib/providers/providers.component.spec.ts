import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import { MAP_PROVIDERS } from '../locations/datacenter-map';

import { providerCategories } from './provider-catalog';
import { SpirdeProvidersComponent } from './providers.component';

describe('SpirdeProvidersComponent', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ENVIRONMENT,
          useValue: { application: { productName: 'Spirde' }, socialPreview: { urls: { image: '' } } },
        },
      ],
    });

    const fixture = TestBed.createComponent(SpirdeProvidersComponent);

    fixture.detectChanges();

    const section = (fixture.nativeElement as HTMLElement).querySelector('#providers') as HTMLElement;
    const names = () => [...section.querySelectorAll('h4')].map((name) => name.textContent?.trim());

    return { fixture, section, names };
  }

  it('lists every category and filters by one', () => {
    const { fixture, section, names } = setup();
    const chips = [...section.querySelectorAll<HTMLButtonElement>('.spirde-chip')];
    const all = names();

    expect(all).toHaveLength(MAP_PROVIDERS.length + 11);
    expect(section.querySelector('[role=status]')?.textContent).toBe(String(all.length));

    chips[3].click();
    fixture.detectChanges();

    expect(names()).toEqual(['Cloudflare', 'The name servers of your registrar']);
    expect(chips.map((chip) => chip.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
    ]);

    chips[0].click();
    fixture.detectChanges();

    expect(names()).toEqual(all);
  });

  it('links each server provider to its locations', () => {
    const { section } = setup();
    const links = [...section.querySelectorAll('a')].map((link) => link.getAttribute('href'));

    expect(links.filter((href) => href?.includes('provider='))).toEqual(
      MAP_PROVIDERS.map(({ id }) => `/locations?provider=${id}#map`),
    );
  });
});

describe('providerCategories', () => {
  it('counts the places of a provider and names a single one', () => {
    const servers = providerCategories('de')[0].entries;

    expect(servers.find(({ id }) => id === 'hetzner')?.text).toMatch(/^\d+ cities in \d+ countries$/);
    expect(servers.find(({ id }) => id === 'dataforest')?.text).toBe('Frankfurt, Deutschland');
  });
});
