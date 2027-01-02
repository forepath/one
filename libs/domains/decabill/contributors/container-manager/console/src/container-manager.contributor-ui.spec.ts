import { CONTAINER_MANAGER_CONSOLE, SWARM_VOLUMES_DIALOG } from '@decabill/container-manager-api';
import { contributorOfferUi, serviceTabUi } from '@forepath/decabill/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { SwarmVolumesDialogComponent } from './components/swarm-volumes-dialog/swarm-volumes-dialog.component';
import containerManager from './container-manager.contributor-ui';
import { SwarmDetailPageComponent } from './pages/swarm-detail-page/swarm-detail-page.component';
import { SwarmsPageComponent } from './pages/swarms-page/swarms-page.component';
import { ContainerManagerConsoleService } from './services/container-manager-console.service';

describe('containers contributor', () => {
  it('has the swarms for customers and admins', async () => {
    const pages = containerManager.routes ?? [];

    expect(pages.map(({ id, area, label }) => [id, area, label?.()])).toEqual([
      ['swarms', 'customer', 'Swarms'],
      ['swarms', 'admin', 'Swarms'],
    ]);
    await expect(Promise.all(pages.map(({ load }) => load()))).resolves.toEqual(
      [{}, { containerSwarmsAdmin: true }].map((data) => [
        { path: '', component: SwarmsPageComponent, data },
        { path: ':swarmId', component: SwarmDetailPageComponent, data },
      ]),
    );
  });

  it('opens a swarm from the quick search', () => {
    const kind = containerManager.quickSearch?.()['container-manager.swarm'];

    expect([kind?.label, kind?.icon]).toEqual(['Swarms', 'boxes']);
    expect(kind?.link({ id: 'id-1', parentId: null, itemId: null, area: 'admin' })).toEqual({
      commands: ['/administration/extensions/swarms', 'id-1'],
    });
  });

  it('names its settings and itself', () => {
    expect(containerManager.displayName()).toBe('Containers');
    expect(Object.keys(containerManager.labels?.settings ?? {})).toEqual([
      'BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL',
      'BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY',
      'BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS',
    ]);
  });

  it('adds a tab to the services', () => {
    const [tab] = listContributions(containerManager, serviceTabUi);

    expect([tab.id, tab.label?.()]).toEqual(['container-manager', 'Containers']);
  });

  it('offers drafts and the questions about volumes to other add-ons', async () => {
    const offers = listContributions(containerManager, contributorOfferUi);

    expect(offers.map(({ offer }) => offer)).toEqual([CONTAINER_MANAGER_CONSOLE, SWARM_VOLUMES_DIALOG]);
    await expect(offers[0].service?.()).resolves.toBe(ContainerManagerConsoleService);
    await expect(offers[1].dialog?.()).resolves.toBe(SwarmVolumesDialogComponent);
  });

  it('loads its state with the tab', async () => {
    await expect(containerManager.state?.()).resolves.toHaveLength(10);
  });
});
