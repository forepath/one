import { Component, RESPONSE_INIT, type ResponseInit } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta, Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ENVIRONMENT } from '@forepath/shared/frontend/util-configuration';

import { createSharedNotFoundRoute } from '../not-found.routes';

import { SharedNotFoundPageComponent } from './not-found-page.component';

@Component({ selector: 'shared-test-home', template: '<p>home</p>', standalone: true })
class TestHomeComponent {}

describe('SharedNotFoundPageComponent', () => {
  function configure(responseInit: ResponseInit | null): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: TestHomeComponent },
          { path: 'pricing', component: TestHomeComponent },
          { path: 'contact', component: TestHomeComponent },
          createSharedNotFoundRoute({ brand: 'decabill' }),
        ]),
        {
          provide: ENVIRONMENT,
          useValue: {
            application: { productName: 'Decabill' },
            socialPreview: { urls: { image: 'https://decabill.com/assets/images/og-preview.png' } },
          },
        },
        ...(responseInit ? [{ provide: RESPONSE_INIT, useValue: responseInit }] : []),
      ],
    });
  }

  it('renders the not-found page for unknown URLs instead of redirecting to the home page', async () => {
    configure(null);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/does/not/exist', SharedNotFoundPageComponent);

    expect(page).toBeInstanceOf(SharedNotFoundPageComponent);
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('not found');
    expect(harness.routeNativeElement?.querySelector('shared-test-home')).toBeNull();
    expect(TestBed.inject(Title).getTitle()).toBe('Page not found :: Decabill');
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe('noindex, follow');
  });

  it.each([
    [0, '/'],
    [1, '/contact'],
  ])('call to action %p navigates to %p', async (index, url) => {
    configure(null);
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/nope', SharedNotFoundPageComponent);

    const buttons = harness.routeNativeElement?.querySelectorAll<HTMLButtonElement>('fpc-button button') ?? [];

    expect(buttons).toHaveLength(2);
    buttons[index].click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe(url);
  });

  it('sets status 404 on RESPONSE_INIT during server rendering', async () => {
    const responseInit: ResponseInit = {};

    configure(responseInit);
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/nope', SharedNotFoundPageComponent);

    expect(responseInit.status).toBe(404);
  });

  it('leaves RESPONSE_INIT alone on known routes', async () => {
    const responseInit: ResponseInit = {};

    configure(responseInit);
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/pricing', TestHomeComponent);

    expect(responseInit.status).toBeUndefined();
  });
});
