import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));
jest.mock('ng-apexcharts', () => {
  const { NgModule } = jest.requireActual('@angular/core');

  @NgModule({})
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

import { ServiceDetailRouteComponent } from './service-detail-route.component';

const log: string[] = [];

@Component({ selector: 'framework-service-detail-page', standalone: true, template: 'page' })
class PageStubComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private id = '';

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('itemId') ?? '';
    log.push(`open ${this.id} ${this.route.snapshot.paramMap.get('tab')}`);
  }

  ngOnDestroy(): void {
    log.push(`close ${this.id}`);
  }
}

describe('ServiceDetailRouteComponent', () => {
  it('opens a new page per service, after closing the previous one, and keeps it between tabs', async () => {
    TestBed.overrideComponent(ServiceDetailRouteComponent, { set: { imports: [PageStubComponent] } });
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            {
              path: 'subscriptions/:subscriptionId/services/:itemId',
              children: [
                { path: '', pathMatch: 'full', redirectTo: 'details' },
                { path: ':tab', component: ServiceDetailRouteComponent },
              ],
            },
          ],
          withRouterConfig({ paramsInheritanceStrategy: 'always' }),
        ),
      ],
    });

    const harness = await RouterTestingHarness.create('/subscriptions/s1/services/a/details');

    await harness.navigateByUrl('/subscriptions/s1/services/a/network-manager');
    expect(log).toEqual(['open a details']);

    // As the sidebar links it, once within the same subscription and once to another one.
    await harness.navigateByUrl('/subscriptions/s1/services/b');
    await harness.navigateByUrl('/subscriptions/s2/services/c');
    expect(log).toEqual(['open a details', 'close a', 'open b details', 'close b', 'open c details']);
    expect(harness.routeNativeElement?.querySelectorAll('framework-service-detail-page')).toHaveLength(1);
  });
});
