import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import { SpirdeLocationsComponent } from './locations.component';

describe('SpirdeLocationsComponent', () => {
  it.each([
    ['hetzner', 'hetzner'],
    ['unknown', null],
    ['constructor', null],
    ['', null],
  ])('opens with the provider of the link (%p)', async (provider, expected) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ provider }) } },
        },
        {
          provide: ENVIRONMENT,
          useValue: { application: { productName: 'Spirde' }, socialPreview: { urls: { image: '' } } },
        },
      ],
    });

    const fixture = TestBed.createComponent(SpirdeLocationsComponent);

    // The first render matches the prerendered page.
    expect(fixture.componentInstance.providerId()).toBeNull();

    fixture.autoDetectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.providerId()).toBe(expected);
  });
});
