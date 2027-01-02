import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, type LoadChildrenCallback, provideRouter, type Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  customerTaskUi,
  defineDecabillContributorUi,
  dnsAccountSectionUi,
  dnsZonePageUi,
  navigationUi,
  offeredServiceUi,
  pageTabUi,
  offerPlanFieldsUi,
  orderPlanFieldsUi,
  serviceChartLinesUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';
import { consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import type { DecabillNotificationContext } from '../notifications/decabill-notification.types';

import { toContributorUiModule } from './contributor-ui.adapter';
import type { ContributorPage } from './contributor-ui.types';

@Component({ template: '' })
class ZonePage {
  readonly route = inject(ActivatedRoute).snapshot;
}

describe('toContributorUiModule', () => {
  const listPages = jest.fn();
  const loadTab = jest.fn();
  const loadSection = jest.fn();
  const loadLines = jest.fn();
  const loadPageTab = jest.fn();
  const findService = jest.fn();
  const loadFields = jest.fn();
  const pageRoutes: Routes = [{ path: ':id' }];
  const ui = defineDecabillContributorUi({
    key: 'sample',
    displayName: () => 'Sample',
    labels: { settings: { SAMPLE_INTERVAL: { title: 'Interval', description: 'How often' } } },
    routes: [
      { id: 'samples', area: 'customer', label: () => 'Samples', load: async () => pageRoutes },
      {
        id: 'samples',
        area: 'admin',
        label: () => 'Samples',
        title: () => 'All samples',
        load: async () => pageRoutes,
      },
    ],
    notices: () => ({
      events: { 'sample.done': { title: 'Done', message: 'The sample is done' } },
      codes: { 'sample.old': { title: 'Old', message: 'The sample is old' } },
    }),
    contributes: [
      navigationUi(listPages),
      serviceTabUi({ id: 'sample', label: () => 'Sample tab', load: loadTab }),
      serviceTabUi({ id: 'plain', load: loadTab }),
      dnsAccountSectionUi({ load: loadSection }),
      serviceChartLinesUi({ load: loadLines }),
      pageTabUi({ pageId: 'swarms', id: 'samples', label: () => 'Samples', load: loadPageTab }),
      offeredServiceUi(consoleOffer('sample', 'console'), findService),
      dnsZonePageUi({ load: async () => ZonePage }),
      orderPlanFieldsUi({ serviceKind: 'domain', stepLabel: () => 'Sample step', load: loadFields }),
      offerPlanFieldsUi({ serviceKind: 'domain', load: loadFields }),
      customerTaskUi(() => ({ 'sample.open': { title: () => 'Open' } as never })),
    ],
  });
  const module = toContributorUiModule(ui);
  const pagesOf = (id: string): readonly ContributorPage[] => [module.pages?.[id] ?? []].flat();

  it('passes the pages in the sidebar on', () => {
    expect(toContributorUiModule(ui).navigation).toEqual([listPages]);
  });

  it('keeps tabs unloaded and uses the label of the backend when there is none', () => {
    expect(module.lazyTabs).toEqual({ sample: { ui, load: loadTab }, plain: { ui, load: loadTab } });
    expect(module.tabLabels?.()).toEqual({ sample: 'Sample tab' });
    expect(loadTab).not.toHaveBeenCalled();
  });

  it('keeps tabs of other pages and offers unloaded', () => {
    expect(module.pageTabs).toEqual({ swarms: [{ id: 'samples', label: 'Samples', lazy: { ui, load: loadPageTab } }] });
    expect(module.offers).toEqual([{ offer: 'offer:sample:console', service: findService, ui }]);
    expect([loadPageTab.mock.calls, findService.mock.calls]).toEqual([[], []]);
  });

  it('keeps the fields of plans unloaded', () => {
    expect(module.orderPlanFields).toEqual({ domain: { ui, load: loadFields, stepLabel: 'Sample step' } });
    expect(module.offerPlanFields).toEqual({ domain: { ui, load: loadFields } });
    expect(loadFields).not.toHaveBeenCalled();
  });

  it('keeps the lines for charts unloaded', () => {
    expect(module.serviceChartLines).toEqual([{ ui, load: loadLines }]);
    expect(loadLines).not.toHaveBeenCalled();
  });

  it('offers one page per area', () => {
    expect(pagesOf('samples').map(({ area, label, title }) => [area, label, title])).toEqual([
      ['customer', 'Samples', 'Samples'],
      ['admin', 'Samples', 'All samples'],
    ]);
  });

  it('loads a page together with the state of the contributor', async () => {
    const loadProviders = jest.fn().mockResolvedValue(['state']);

    TestBed.configureTestingModule({
      providers: [{ provide: ContributorInjectorsService, useValue: { loadProviders } }],
    });

    const loadChildren = pagesOf('samples')[0].routes[0].loadChildren as LoadChildrenCallback;
    const routes = await TestBed.runInInjectionContext(() => loadChildren());

    expect(loadProviders).toHaveBeenCalledWith(ui);
    expect(routes).toEqual([{ path: '', providers: ['state'], children: pageRoutes }]);
  });

  it('keeps the section for DNS accounts unloaded and loads the page of a DNS zone together with its state', async () => {
    const loadProviders = jest.fn().mockResolvedValue(['state']);

    TestBed.configureTestingModule({
      providers: [{ provide: ContributorInjectorsService, useValue: { loadProviders } }],
    });

    const loadChildren = module.dnsZoneRoutes?.[0].loadChildren as LoadChildrenCallback;

    expect(module.dnsAccountSections).toEqual([{ ui, load: loadSection }]);
    expect(loadSection).not.toHaveBeenCalled();
    expect(await TestBed.runInInjectionContext(() => loadChildren())).toEqual([
      { path: '', providers: ['state'], children: [{ path: '', component: ZonePage }] },
    ]);
  });

  it('tells the page of a DNS zone which zone it is and that it is in the administration', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'dns-zones/:domainId', data: { dnsDomainsAdmin: true }, children: [...(module.dnsZoneRoutes ?? [])] },
        ]),
        { provide: ContributorInjectorsService, useValue: { loadProviders: async () => [] } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const { route } = await harness.navigateByUrl('/dns-zones/z1', ZonePage);

    expect([route.paramMap.get('domainId'), route.data['dnsDomainsAdmin']]).toEqual(['z1', true]);
  });

  it('passes on the words', () => {
    const context = {} as DecabillNotificationContext;

    expect(Object.keys(module.settingLabels ?? {})).toEqual(['SAMPLE_INTERVAL']);
    expect(Object.keys(module.notificationPresenters?.(context) ?? {})).toEqual(['sample.done']);
    expect(Object.keys(module.noticePresenters?.(context) ?? {})).toEqual(['sample.old']);
    expect(module.notificationSources?.()).toEqual({ sample: 'Sample' });
    expect(Object.keys(module.customerTaskPresenters?.() ?? {})).toEqual(['sample.open']);
  });

  it('works for a contributor that only has a name', () => {
    const bare = toContributorUiModule(defineDecabillContributorUi({ key: 'bare', displayName: () => 'Bare' }));

    expect(bare.pages).toEqual({});
    expect(bare.quickSearchKinds?.()).toEqual({});
    expect(bare.notificationPresenters?.({} as DecabillNotificationContext)).toEqual({});
  });
});
