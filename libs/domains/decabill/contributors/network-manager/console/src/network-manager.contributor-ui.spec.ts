import type { Routes } from '@angular/router';
import { serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import networkManager from './network-manager.contributor-ui';
import { NetworkPresetsPageComponent } from './pages/network-presets-page/network-presets-page.component';

describe('network manager contributor', () => {
  it.each([
    ['firewall-presets', 'firewall'],
    ['ips-presets', 'ips'],
  ])('has the page %s for customers and admins', async (id, kind) => {
    const pages = (networkManager.routes ?? []).filter((route) => route.id === id);
    const routes: Routes[] = await Promise.all(pages.map((page) => page.load()));

    expect(pages.map((page) => page.area)).toEqual(['customer', 'admin']);
    expect(routes).toEqual([
      [{ path: '', component: NetworkPresetsPageComponent, data: { networkPresetKind: kind } }],
      [{ path: '', component: NetworkPresetsPageComponent, data: { networkPresetKind: kind, networkAdmin: true } }],
    ]);
  });

  it('opens the same pages from the quick search', () => {
    const kinds = networkManager.quickSearch?.() ?? {};

    expect(Object.keys(kinds)).toEqual(['network-manager.firewall-preset', 'network-manager.ips-preset']);
    expect(kinds['network-manager.ips-preset'].label).toBe('IDS / IPS presets');
  });

  it('names its settings and itself', () => {
    expect(networkManager.displayName()).toBe('Network');
    expect(Object.keys(networkManager.labels?.settings ?? {})).toEqual([
      'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
      'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
      'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
    ]);
  });

  it('translates the label of its tab', () => {
    const [tab] = listContributions(networkManager, serviceTabUi);

    expect([tab.id, tab.label?.()]).toEqual(['network-manager', 'Network']);
  });

  it('loads its state with the tab', async () => {
    await expect(networkManager.state?.()).resolves.toHaveLength(15);
    expect(networkManager.contributes).toHaveLength(1);
  });
});
