import { customerTaskUi, serviceChartLinesUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import alertManager from './alert-manager.contributor-ui';
import { AlertsTabComponent } from './components/alerts-tab/alerts-tab.component';
import { AlertChannelsPageComponent } from './pages/alert-channels-page/alert-channels-page.component';
import { AlertPresetsPageComponent } from './pages/alert-presets-page/alert-presets-page.component';
import { AlertChartLinesService } from './services/alert-chart-lines.service';

describe('alerts contributor', () => {
  it('offers both pages to customers and admins', async () => {
    const pages = alertManager.routes ?? [];

    expect(pages.map((page) => [page.id, page.area, page.label?.(), page.title?.()])).toEqual([
      ['alert-channels', 'customer', 'Alert channels', 'Where alerts are sent, and their history'],
      ['alert-channels', 'admin', 'Alert channels', 'Alert channels and history of all customers'],
      ['alert-presets', 'customer', 'Alert presets', 'Sets of alerts for several services'],
      ['alert-presets', 'admin', 'Alert presets', 'Alert presets of customers, and presets for everyone'],
    ]);
    await expect(Promise.all(pages.map((page) => page.load()))).resolves.toEqual([
      [{ path: '', component: AlertChannelsPageComponent }],
      [{ path: '', component: AlertChannelsPageComponent, data: { alertsAdmin: true } }],
      [{ path: '', component: AlertPresetsPageComponent }],
      [{ path: '', component: AlertPresetsPageComponent, data: { alertsAdmin: true } }],
    ]);
  });

  it('brings the tab of a service, lines for its charts and its state', async () => {
    const [tab] = listContributions(alertManager, serviceTabUi);
    const [lines] = listContributions(alertManager, serviceChartLinesUi);

    expect([tab.id, tab.label?.()]).toEqual(['alert-manager', 'Alerts']);
    await expect(tab.load()).resolves.toBe(AlertsTabComponent);
    await expect(lines.load()).resolves.toBe(AlertChartLinesService);
    await expect(alertManager.state?.()).resolves.toHaveLength(5);
  });

  it('has words for tasks, notices, quick search and its settings', () => {
    const [tasks] = listContributions(alertManager, customerTaskUi);

    expect(Object.keys(tasks())).toEqual(['alert-manager.firing']);
    expect(Object.keys(alertManager.notices?.({} as never).events ?? {})).toEqual([
      'alert.triggered',
      'alert.resolved',
    ]);
    expect(Object.keys(alertManager.quickSearch?.() ?? {})).toEqual(['alert-manager.channel', 'alert-manager.preset']);
    expect(Object.keys(alertManager.labels?.settings ?? {})).toHaveLength(8);
    expect(alertManager.displayName()).toBe('Alerts');
  });
});
