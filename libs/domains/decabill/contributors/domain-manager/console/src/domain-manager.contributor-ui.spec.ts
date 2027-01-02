import { offerPlanFieldsUi, orderPlanFieldsUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { DomainContactsPageComponent } from './components/domain-contacts-page/domain-contacts-page.component';
import { DomainDetailPageComponent } from './components/domain-detail-page/domain-detail-page.component';
import { DomainOrderFieldsComponent } from './components/domain-order-fields/domain-order-fields.component';
import { DomainTabComponent } from './components/domain-tab/domain-tab.component';
import { OfferDomainFieldsComponent } from './components/offer-domain-fields/offer-domain-fields.component';
import { RegisteredDomainsPageComponent } from './components/registered-domains-page/registered-domains-page.component';
import { DOMAIN_MANAGER_STATE } from './constants/domain-manager-state.constants';
import domainManager from './domain-manager.contributor-ui';

describe('Domains in the console', () => {
  const load = (id: string, area: string): Promise<unknown> | undefined =>
    domainManager.routes?.find((route) => route.id === id && route.area === area)?.load();

  it.each([
    ['customer', undefined],
    ['admin', { registeredDomainsAdmin: true }],
  ])('has the domains and their contacts (%s)', async (area, data) => {
    expect(await load('registered-domains', area)).toEqual([
      { path: '', component: RegisteredDomainsPageComponent, data },
      { path: ':domainId', component: DomainDetailPageComponent, data },
    ]);
    expect(await load('domain-contacts', area)).toEqual([{ path: '', component: DomainContactsPageComponent, data }]);
  });

  it('adds its tab to services and its fields to orders and offers of domains', async () => {
    const [tab] = listContributions(domainManager, serviceTabUi);
    const [order] = listContributions(domainManager, orderPlanFieldsUi);
    const [offer] = listContributions(domainManager, offerPlanFieldsUi);

    expect([tab.id, tab.label?.()]).toEqual(['domain', 'Domain']);
    expect(await tab.load()).toBe(DomainTabComponent);
    expect([order.serviceKind, order.stepLabel(), offer.serviceKind]).toEqual(['domain', 'Domain', 'domain']);
    expect(await order.load()).toBe(DomainOrderFieldsComponent);
    expect(await offer.load()).toBe(OfferDomainFieldsComponent);
  });

  it('loads its state with its first part', async () => {
    expect(await domainManager.state?.()).toBe(DOMAIN_MANAGER_STATE);
  });
});
