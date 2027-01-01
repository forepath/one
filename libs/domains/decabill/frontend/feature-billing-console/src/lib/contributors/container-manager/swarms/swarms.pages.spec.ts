import '@angular/localize/init';

import { Component, ComponentRef, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { ComposeDraftHandoffService } from '../../compose-draft-handoff.service';
import { CONTRIBUTOR_PAGE_TABS } from '../../contributor-ui.types';
import { ContainerManagerService } from '../container-manager.service';
import { ServiceSwarmPanelComponent } from '../service-swarm-panel/service-swarm-panel.component';

import { ContainerSwarmsService } from './container-swarms.service';
import {
  OPTIONS,
  SERVICE_SWARM,
  STACK,
  stackVolume,
  SWARM_ID,
  SWARM_SERVICE,
  swarmDetail,
  swarmNode,
  swarmVolume,
} from './container-swarms.test-fixtures';
import type { SwarmRecovery } from './container-swarms.types';
import { SwarmDetailPageComponent } from './swarm-detail-page/swarm-detail-page.component';
import { SwarmRecoveryModalComponent } from './swarm-detail-page/swarm-recovery-modal/swarm-recovery-modal.component';
import { SwarmHistoryTabComponent } from './swarm-detail-page/tabs/swarm-history-tab/swarm-history-tab.component';
import { SwarmNodesTabComponent } from './swarm-detail-page/tabs/swarm-nodes-tab/swarm-nodes-tab.component';
import { SwarmServicesTabComponent } from './swarm-detail-page/tabs/swarm-services-tab/swarm-services-tab.component';
import { SwarmStacksTabComponent } from './swarm-detail-page/tabs/swarm-stacks-tab/swarm-stacks-tab.component';
import { SwarmVolumeDecisionModalComponent } from './swarm-detail-page/tabs/swarm-volumes-tab/swarm-volume-decision-modal/swarm-volume-decision-modal.component';
import { SwarmVolumeMoveModalComponent } from './swarm-detail-page/tabs/swarm-volumes-tab/swarm-volume-move-modal/swarm-volume-move-modal.component';
import { SwarmVolumesTabComponent } from './swarm-detail-page/tabs/swarm-volumes-tab/swarm-volumes-tab.component';
import { SwarmFormModalComponent } from './swarm-form-modal/swarm-form-modal.component';
import { SwarmNodesModalComponent } from './swarm-nodes-modal/swarm-nodes-modal.component';
import { SwarmStackVolumesModalComponent } from './swarm-stack-volumes-modal/swarm-stack-volumes-modal.component';
import { SwarmsPageComponent } from './swarms-page/swarms-page.component';

jest.mock('../../../monaco-editor-wrapper/monaco-editor-wrapper.component', () => {
  const { Component, EventEmitter, Input, Output } = jest.requireActual('@angular/core');

  class MonacoEditorWrapperComponent {
    valueChange = new EventEmitter();
  }

  Input()(MonacoEditorWrapperComponent.prototype, 'value');
  Input()(MonacoEditorWrapperComponent.prototype, 'language');
  Input()(MonacoEditorWrapperComponent.prototype, 'editorHeight');
  Input()(MonacoEditorWrapperComponent.prototype, 'readOnly');
  Output()(MonacoEditorWrapperComponent.prototype, 'valueChange');
  Component({ selector: 'framework-monaco-editor-wrapper', standalone: true, template: '' })(
    MonacoEditorWrapperComponent,
  );

  return { MonacoEditorWrapperComponent };
});

const RECOVERY: SwarmRecovery = {
  possible: true,
  reason: null,
  managers: [
    { nodeId: 'node-1', name: 'web-1', answers: true, candidate: true, confirm: 'confirm-1' },
    { nodeId: 'node-2', name: 'web-2', answers: false, candidate: false, confirm: null },
  ],
};

// Decorated by hand: a class decorator in this file would move the mock above behind the imports.
class ExtraTabComponent {
  recordId = '';
  adminMode = false;
}

Input()(ExtraTabComponent.prototype, 'recordId');
Input()(ExtraTabComponent.prototype, 'adminMode');
Component({ selector: 'framework-extra-tab', template: '<i data-testid="extra">{{ recordId }}</i>' })(
  ExtraTabComponent,
);

describe('swarm pages', () => {
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
  let api: Record<string, jest.Mock>;
  let navigate: jest.SpyInstance;
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  function configure(admin = false, tab = '') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ContainerSwarmsService, useValue: api },
        { provide: ContainerManagerService, useValue: {} },
        {
          provide: CONTRIBUTOR_PAGE_TABS,
          useValue: { swarms: [{ id: 'extra', label: 'Extra', component: ExtraTabComponent }] },
        },
        { provide: NotifyService, useValue: notify },
        { provide: AuthService, useValue: { getUser: jest.fn(() => of({ email: 'customer@example.com' })) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { data: admin ? { containerSwarmsAdmin: true } : {} },
            paramMap: of(convertToParamMap({ swarmId: SWARM_ID })),
            queryParamMap: of(convertToParamMap(tab ? { tab } : {})),
          },
        },
      ],
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  }

  function render<T>(
    component: new (...args: never[]) => T,
    inputs: Record<string, unknown> = {},
  ): { fixture: ComponentFixture<T>; page: T; el: HTMLElement; ref: ComponentRef<T> } {
    const fixture = TestBed.createComponent(component as never) as ComponentFixture<T>;

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, el: fixture.nativeElement, ref: fixture.componentRef };
  }

  const byId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  beforeEach(() => {
    jest.clearAllMocks();
    api = {
      list: jest.fn(() => of({ items: [{ ...swarmDetail(), userId: 'user-1' }], total: 1 })),
      options: jest.fn(() => of(OPTIONS)),
      get: jest.fn(() => of(swarmDetail())),
      create: jest.fn(() => of(swarmDetail())),
      update: jest.fn(() => of(swarmDetail({ name: 'renamed' }))),
      dissolve: jest.fn(() => of(null)),
      retry: jest.fn(() => of(null)),
      history: jest.fn(() => of([])),
      recovery: jest.fn(() => of(RECOVERY)),
      recover: jest.fn(() => of(swarmDetail({ state: 'recovering' }))),
      addNodes: jest.fn(() => of(swarmDetail())),
      nodeAction: jest.fn(() => of(null)),
      getStack: jest.fn(() =>
        of({ ...STACK, composeYaml: 'services: {}', env: 'A=b', limits: [], hints: [], volumes: [swarmVolume()] }),
      ),
      previewStack: jest.fn(() => of({ volumes: [] })),
      volumes: jest.fn(() => of([swarmVolume()])),
      decideVolume: jest.fn(() => of([swarmVolume()])),
      moveVolume: jest.fn(() => of([swarmVolume({ state: 'moving' })])),
      deleteVolume: jest.fn(() => of([])),
      createStack: jest.fn(() =>
        of({
          ...STACK,
          composeYaml: '',
          env: '',
          limits: [],
          hints: [{ code: 'short_grace', service: 'db', value: '10s' }],
        }),
      ),
      updateStack: jest.fn(() => of({ ...STACK, composeYaml: '', env: '', limits: [], hints: [] })),
      redeployStack: jest.fn(() => of(null)),
      removeStack: jest.fn(() => of(null)),
      services: jest.fn(() => of({ services: [SWARM_SERVICE], collectedAt: '' })),
      scale: jest.fn(() => of(undefined)),
      restart: jest.fn(() => of(undefined)),
      logs: jest.fn(() => of(['listening'])),
    };
    consoleErrors = [];
    errorSpy = jest.spyOn(console, 'error').mockImplementation((...args) => void consoleErrors.push(args.join(' ')));
  });

  afterEach(() => {
    errorSpy.mockRestore();
    expect(consoleErrors.filter((entry) => /NG0/.test(entry))).toEqual([]);
  });

  describe('list', () => {
    it('lists swarms and opens the detail page', () => {
      configure();
      const { page, el } = render(SwarmsPageComponent);

      expect(api['list']).toHaveBeenCalledWith(false, '');
      expect(el.textContent).toContain('production');
      expect(el.textContent).toContain('backbone');
      expect(byId(el, 'container-swarms-back')).not.toBeNull();

      page.open(page.swarms()[0]);
      expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms', SWARM_ID]);
    });

    it('shows administrators the customer and filters by one', () => {
      configure(true);
      const { page, fixture, el } = render(SwarmsPageComponent);

      fixture.detectChanges();
      expect(el.textContent).toContain('customer@example.com');
      expect(byId(el, 'container-swarms-back')).toBeNull();

      page.filterCustomer('user-1');
      expect(api['list']).toHaveBeenLastCalledWith(true, 'user-1');
    });

    it('shows a failed request', () => {
      api['list'].mockReturnValue(throwError(() => ({ error: { message: 'nope' } })));
      configure();

      expect(render(SwarmsPageComponent).page.error()).toBe('nope');
    });
  });

  describe('create and edit', () => {
    it('offers servers of the network and makes the first one the manager', () => {
      configure();
      const { page } = render(SwarmFormModalComponent, { open: true, server: 'item-1' });

      expect(page.networkId()).toBe('net-1');
      expect(page.selected()).toEqual(['item-1']);
      expect(page.managers()).toEqual(['item-1']);
      expect(page.valid()).toBe(false);

      page.name = 'production';
      page.save();
      expect(api['create']).toHaveBeenCalledWith(
        {
          name: 'production',
          description: '',
          networkId: 'net-1',
          nodes: [{ subscriptionId: 'sub-1', itemId: 'item-1', role: 'manager' }],
        },
        false,
      );
      expect(page.open()).toBe(false);
    });

    it('drops servers that are not in a newly chosen network', () => {
      configure();
      const { page } = render(SwarmFormModalComponent, { open: true, server: 'item-1' });

      page.chooseNetwork('net-2');
      expect(page.selected()).toEqual([]);
      expect(page.managers()).toEqual([]);
    });

    it('defines a swarm without any server', () => {
      configure();
      const { page } = render(SwarmFormModalComponent, { open: true });

      page.name = 'later';
      page.save();
      expect(api['create'].mock.calls[0][0].nodes).toEqual([]);
    });

    it('lets administrators choose the customer first', () => {
      configure(true);
      const { page } = render(SwarmFormModalComponent, { open: true, adminMode: true });

      expect(api['options']).not.toHaveBeenCalled();
      page.chooseCustomer('user-1');
      expect(api['options']).toHaveBeenCalledWith(true, 'user-1');
      page.name = 'production';
      page.save();
      expect(api['create'].mock.calls[0][0].userId).toBe('user-1');
    });

    it('edits the name only and keeps the dialog open after an error', () => {
      api['update'].mockReturnValue(throwError(() => ({ error: { message: 'taken' } })));
      configure();
      const { page } = render(SwarmFormModalComponent, { open: true, swarm: swarmDetail() });

      page.name = 'renamed';
      page.save();
      expect(api['update']).toHaveBeenCalledWith(SWARM_ID, { name: 'renamed', description: '' }, false);
      expect(page.error()).toBe('taken');
      expect(page.open()).toBe(true);
    });

    it('adds servers with their role', () => {
      configure();
      const { page } = render(SwarmNodesModalComponent, { open: true, swarm: swarmDetail() });

      page.selected.set(['item-1']);
      page.save();
      expect(api['addNodes']).toHaveBeenCalledWith(
        SWARM_ID,
        [{ subscriptionId: 'sub-1', itemId: 'item-1', role: 'worker' }],
        false,
      );
      expect(page.open()).toBe(false);
    });
  });

  describe('detail page', () => {
    it('shows state, warnings and the servers', () => {
      api['get'].mockReturnValue(of(swarmDetail({ warnings: ['single_manager'] })));
      configure();
      const { el, page } = render(SwarmDetailPageComponent);

      expect(el.textContent).toContain('production');
      expect(byId(el, 'container-swarm-warning')).not.toBeNull();
      expect(byId(el, 'container-swarm-nodes')).not.toBeNull();
      expect(byId(el, 'container-swarm-planned')).toBeNull();
      expect(page.retryable()).toBe(false);
    });

    it('switches between the tabs', () => {
      configure();
      const { el, page, fixture } = render(SwarmDetailPageComponent);

      for (const [tab, id] of [
        ['stacks', 'container-swarm-stacks'],
        ['services', 'container-swarm-services'],
        ['volumes', 'container-swarm-volumes'],
        ['history', 'container-swarm-history'],
      ]) {
        page.openTab(tab);
        fixture.detectChanges();
        expect(byId(el, id)).not.toBeNull();
      }

      page.openTab('unknown');
      expect(page.activeTab()).toBe('history');
    });

    it('shows tabs of other add-ons and opens the tab of the address', () => {
      configure(false, 'extra');
      const { el, page } = render(SwarmDetailPageComponent);

      expect(page.tabs.map(({ id }) => id).slice(0, 3)).toEqual(['nodes', 'extra', 'stacks']);
      expect(page.activeTab()).toBe('extra');
      expect(byId(el, 'extra')?.textContent).toBe(SWARM_ID);
      page.openTab('volumes');
      expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { tab: 'volumes' } }));
    });

    it('dissolves a running swarm in the background and a planned one at once', () => {
      configure();
      const { page } = render(SwarmDetailPageComponent);

      page.askDissolve();
      page.force = true;
      page.dissolve();
      expect(api['dissolve']).toHaveBeenCalledWith(SWARM_ID, true, false, undefined);
      expect(navigate).not.toHaveBeenCalled();

      page.swarm.set(swarmDetail({ state: 'planned' }));
      page.askDissolve();
      expect(page.force).toBe(false);
      page.dissolve();
      expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms']);
    });

    it('returns to the list once a dissolved swarm is gone', () => {
      configure();
      const { page } = render(SwarmDetailPageComponent);

      page.swarm.set(swarmDetail({ state: 'dissolving' }));
      api['get'].mockReturnValue(throwError(() => ({ status: 404 })));
      page.load();
      expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms']);
      expect(page.editable()).toBe(false);
    });

    it('says what is wrong with an unreachable swarm and leads to the recovery', () => {
      api['get'].mockReturnValue(of(swarmDetail({ state: 'unreachable', warnings: ['majority_lost'] })));
      configure();
      const { el, page, fixture } = render(SwarmDetailPageComponent);

      expect(byId(el, 'container-swarm-warning')?.textContent).toContain('lost their majority');
      expect(el.textContent).not.toContain('only one manager');
      (byId(el, 'container-swarm-recover')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(page.recoveryOpen()).toBe(true);
      expect(api['recovery']).toHaveBeenCalledWith(SWARM_ID, false);
    });

    it('offers no recovery while the swarm works', () => {
      api['get'].mockReturnValue(of(swarmDetail({ warnings: ['majority_at_risk'] })));
      configure();

      expect(byId(render(SwarmDetailPageComponent).el, 'container-swarm-recover')).toBeNull();
      expect(api['recovery']).not.toHaveBeenCalled();
    });

    it('locks changes while the swarm is being recovered', () => {
      api['get'].mockReturnValue(of(swarmDetail({ state: 'recovering' })));
      configure();
      const { el, page } = render(SwarmDetailPageComponent);

      expect(page.editable()).toBe(false);
      expect(byId(el, 'container-swarm-edit')).toBeNull();
      expect(byId(el, 'container-swarm-dissolve')).not.toBeNull();
      expect(byId(el, 'container-swarm-recovering')).not.toBeNull();
    });

    it('tries again after a failure', () => {
      api['get'].mockReturnValue(of(swarmDetail({ nodes: [swarmNode({ state: 'failed' })] })));
      configure();
      const { page } = render(SwarmDetailPageComponent);

      expect(page.retryable()).toBe(true);
      page.retry();
      expect(api['retry']).toHaveBeenCalledWith(SWARM_ID, false);
    });
  });

  describe('recovery', () => {
    const inputs = { open: true, swarmId: SWARM_ID };

    it('starts only with a manager and the confirmation', () => {
      configure(true);
      const { page } = render(SwarmRecoveryModalComponent, { ...inputs, adminMode: true });
      const saved = jest.fn();

      page.saved.subscribe(saved);
      expect(page.nodeId()).toBe('node-1');
      expect(page.silent()).toBe('web-2');
      page.recover();
      expect(api['recover']).not.toHaveBeenCalled();

      page.confirmed.set(true);
      page.recover();
      expect(api['recover']).toHaveBeenCalledWith(SWARM_ID, 'node-1', 'confirm-1', true);
      expect(page.open()).toBe(false);
      expect(saved).toHaveBeenCalled();
    });

    it('lets the user choose between several managers', () => {
      const managers = RECOVERY.managers.map((manager) => ({
        ...manager,
        candidate: true,
        confirm: `for ${manager.nodeId}`,
      }));

      api['recovery'].mockReturnValue(of({ ...RECOVERY, managers }));
      configure();

      const { page } = render(SwarmRecoveryModalComponent, inputs);

      expect(page.nodeId()).toBe('');
      page.nodeId.set('node-2');
      page.confirmed.set(true);
      page.recover();
      expect(api['recover']).toHaveBeenCalledWith(SWARM_ID, 'node-2', 'for node-2', false);
    });

    it('says why it is not possible and offers nothing', () => {
      api['recovery'].mockReturnValue(
        of({ ...RECOVERY, possible: false, reason: 'enough_managers' } satisfies SwarmRecovery),
      );
      configure();
      const { page } = render(SwarmRecoveryModalComponent, inputs);

      expect(page.refusal()).toContain('Enough managers answer');
      expect(byId(document.body, 'container-swarm-recovery-start')).toBeNull();
    });

    it('asks for a new confirmation after the managers have changed', () => {
      const recovery: SwarmRecovery = {
        ...RECOVERY,
        managers: [
          { ...RECOVERY.managers[0], confirm: 'confirm-2' },
          { ...RECOVERY.managers[1], name: 'web-9' },
        ],
      };

      api['recover'].mockReturnValue(
        throwError(() => ({ error: { code: 'CONTAINER_SWARM_RECOVERY_CONFIRM', recovery } })),
      );
      configure();
      const { page } = render(SwarmRecoveryModalComponent, inputs);

      page.confirmed.set(true);
      page.recover();
      expect(page.open()).toBe(true);
      expect(page.confirmed()).toBe(false);
      expect(page.silent()).toBe('web-9');
      expect(page.recovery()?.managers[0].confirm).toBe('confirm-2');
    });
  });

  describe('tabs', () => {
    it('servers: runs actions at once or after a question', () => {
      configure();
      const { page } = render(SwarmNodesTabComponent, { swarm: swarmDetail() });
      const worker = page.nodes()[1];

      page.onRowAction(worker, 'promote');
      expect(api['nodeAction']).toHaveBeenCalledWith(SWARM_ID, 'node-2', 'promote', false, undefined);
      page.onRowAction(worker, 'leave');
      expect(page.questionOpen()).toBe(true);
      expect(api['nodeAction']).toHaveBeenCalledTimes(1);
      page.confirm();
      expect(api['nodeAction']).toHaveBeenLastCalledWith(SWARM_ID, 'node-2', 'leave', false, undefined);
      page.onRowAction(worker, 'open');
      expect(navigate).toHaveBeenCalledWith(['/subscriptions', 'sub-1', 'services', 'item-2', 'container-manager']);
    });

    it('servers: shows a refused action', () => {
      api['nodeAction'].mockReturnValue(throwError(() => ({ error: { code: 'CONTAINER_SWARM_LAST_MANAGER' } })));
      configure();
      const { page } = render(SwarmNodesTabComponent, { swarm: swarmDetail() });

      page.onRowAction(page.nodes()[1], 'promote');
      expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('last manager'));
    });

    it('servers: shows that a demotion is not done yet', () => {
      configure();
      const node = swarmNode({ role: 'worker', leader: false });

      expect(render(SwarmNodesTabComponent, { swarm: swarmDetail({ nodes: [node] }) }).el.textContent).toContain(
        'still a manager',
      );
    });

    it('stacks: creates one and keeps its hints visible', () => {
      configure();
      const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      page.add();
      fixture.detectChanges();
      expect(page.saveable()).toBe(false);
      page.name.set('Shop');
      expect(page.saveable()).toBe(false);
      page.name.set('shop');
      expect(page.saveable()).toBe(true);
      page.save();
      fixture.detectChanges();
      expect(api['createStack'].mock.calls[0][1]).toMatchObject({ name: 'shop', env: '' });
      expect(page.editor()).toBeNull();
      expect(byId(el, 'container-swarm-stack-hint')).not.toBeNull();
    });

    it('stacks: loads the files for editing with a masked .env', () => {
      configure();
      const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      page.edit(STACK);
      fixture.detectChanges();
      expect(page.yaml()).toBe('services: {}');
      expect(byId(el, 'container-swarm-stack-env-masked')?.textContent).toContain('A=••••••••');
      page.save();
      expect(api['updateStack']).toHaveBeenCalledWith(
        SWARM_ID,
        'stack-1',
        { composeYaml: 'services: {}', env: 'A=b' },
        false,
      );
    });

    it('stacks: shows the files of a stack another add-on manages, read-only', () => {
      const owned = { ...STACK, owner: { module: 'application-store', label: 'Application Store' } };

      configure();
      const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail({ stacks: [owned] }) });

      expect(byId(el, 'container-swarm-stack-owned')?.textContent).toContain('Application Store');
      expect(page.rowMenu(owned).map(({ label }) => label)).toEqual(['Show files']);
      page.edit(owned);
      fixture.detectChanges();
      expect(byId(el, 'container-swarm-stack-owner')).not.toBeNull();
      expect(byId(el, 'container-swarm-stack-save')).toBeNull();
      page.save();
      expect(api['previewStack']).not.toHaveBeenCalled();
    });

    it('stacks: opens the editor with a draft of another add-on', () => {
      configure();
      TestBed.inject(ComposeDraftHandoffService).offerStack({
        swarmId: SWARM_ID,
        name: 'wiki',
        composeYaml: 'services: {}',
        env: 'A=b',
        notes: ['Add the DNS record'],
      });
      const { page, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      expect(page.name()).toBe('wiki');
      expect(page.saveable()).toBe(true);
      expect(byId(el, 'container-swarm-stack-hint')?.textContent).toContain('DNS record');
    });

    it('services: another add-on scales and restarts its own', () => {
      configure();
      const { page } = render(SwarmServicesTabComponent, { swarm: swarmDetail() });
      const menu = page.rowMenu({ ...SWARM_SERVICE, owner: { module: 'application-store', label: 'Store' } });

      expect(menu.map(({ id }) => id)).toEqual(['tasks', 'logs']);
    });

    it('stacks: keeps the editor open after an error', () => {
      api['updateStack'].mockReturnValue(throwError(() => ({ error: { message: 'invalid compose file' } })));
      configure();
      const { page } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      page.edit(STACK);
      page.save();
      expect(page.editorError()).toBe('invalid compose file');
      expect(page.editor()).not.toBeNull();
    });

    it('servers: lists services with local data and only goes on with the list that was confirmed', () => {
      const db = { id: 'vol-1', stack: 'shop', key: 'db', services: ['shop_db'], serverName: 'web-2' };
      const files = { ...db, id: 'vol-2', key: 'files', services: ['shop_web'] };
      const refuse = (confirm: string, volumes: unknown[]) =>
        api['nodeAction'].mockReturnValueOnce(
          throwError(() => ({ error: { code: 'CONTAINER_SWARM_LOCAL_DATA', message: 'x', volumes, confirm } })),
        );

      refuse('one', [db]);
      refuse('two', [db, files]);
      configure();
      const { page, fixture } = render(SwarmNodesTabComponent, { swarm: swarmDetail() });
      const changed = jest.fn();

      page.changed.subscribe(changed);
      page.onRowAction(page.nodes()[1], 'drain');
      page.confirm();
      fixture.detectChanges();
      expect(notify.error).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();

      const dialog = fixture.debugElement.query(({ name }) => name === 'framework-swarm-local-data-dialog');

      expect(dialog.componentInstance.lines()).toEqual([{ id: 'vol-1', text: 'db: shop_db (web-2)' }]);
      expect(dialog.componentInstance.message()).not.toContain('meantime');
      dialog.componentInstance.confirm();
      expect(api['nodeAction']).toHaveBeenLastCalledWith(SWARM_ID, 'node-2', 'drain', false, 'one');
      // Another service is affected by now: it is shown before anything happens.
      expect(changed).not.toHaveBeenCalled();
      expect(dialog.componentInstance.lines()).toHaveLength(2);
      expect(dialog.componentInstance.message()).toContain('meantime');
      dialog.componentInstance.confirm();
      expect(api['nodeAction']).toHaveBeenLastCalledWith(SWARM_ID, 'node-2', 'drain', false, 'two');
      expect(changed).toHaveBeenCalled();
      expect(dialog.componentInstance.open()).toBe(false);
    });

    it('stacks: asks for the server of new local data before anything is saved', () => {
      api['previewStack'].mockReturnValue(of({ volumes: [stackVolume(), stackVolume({ key: 'old', isNew: false })] }));
      api['createStack'].mockReturnValueOnce(throwError(() => ({ error: { message: 'no server fits' } })));
      configure();
      const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      page.add();
      page.name.set('shop');
      page.save();
      fixture.detectChanges();
      expect(api['createStack']).not.toHaveBeenCalled();
      expect(page.volumesOpen()).toBe(true);
      expect(page.saving()).toBe(false);

      page.store([{ key: 'db', itemId: 'item-2' }]);
      fixture.detectChanges();
      expect(page.volumesOpen()).toBe(true);
      expect(page.editorError()).toBe('no server fits');
      // Shown in the dialog, not behind it.
      expect(byId(el, 'container-swarm-stack-error')).toBeNull();

      page.store([{ key: 'db', itemId: 'item-2' }]);
      expect(api['createStack'].mock.calls[1][1]).toMatchObject({ volumes: [{ key: 'db', itemId: 'item-2' }] });
      expect(page.volumesOpen()).toBe(false);
    });

    it('stacks: shows where and why services are pinned', () => {
      configure();
      const { page, fixture, el } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      page.edit(STACK);
      fixture.detectChanges();
      expect(byId(el, 'container-swarm-stack-pin')?.textContent).toContain('shop_db only runs on web-1');
    });

    it('local data of a stack: server, kept data and data per server', () => {
      const kept = [{ volumeId: 'vol-9', stack: 'shop', key: 'data', serverName: 'web-2', usable: true }];

      configure();
      const { page } = render(SwarmStackVolumesModalComponent, {
        open: true,
        volumes: [
          stackVolume(),
          stackVolume({ key: 'files', question: 'renamed', kept }),
          stackVolume({ key: 'logs', question: 'per_server', perServer: true, itemId: null, servers: [] }),
          stackVolume({ key: 'known', isNew: false, fixed: true, servers: [] }),
        ],
        nodes: swarmDetail().nodes,
        saveLabel: 'Save',
      });
      const confirmed = jest.fn();

      page.confirmed.subscribe(confirmed);
      expect(page.rows().map(({ volume }) => volume.key)).toEqual(['db', 'files', 'logs']);
      expect(page.rows()[0].servers.map(({ name }) => name)).toEqual(['web-1', 'web-2']);
      expect(page.valid()).toBe(false);
      page.rows()[0].itemId = 'item-2';
      page.rows()[1].data = 'vol-9';
      page.rows()[2].perServer = true;
      page.revision.set(1);
      expect(page.valid()).toBe(true);
      page.save();
      expect(confirmed).toHaveBeenCalledWith([
        { key: 'db', itemId: 'item-2' },
        { key: 'files', volumeId: 'vol-9' },
        { key: 'logs', perServer: true },
      ]);
      page.rows()[1].data = page.startEmpty;
      page.save();
      expect(confirmed.mock.calls[1][0][1]).toEqual({ key: 'files', startEmpty: true, itemId: 'item-1' });
    });

    it('local data of a stack: names kept data the volume cannot continue with, and still asks', () => {
      const kept = [{ volumeId: 'vol-9', stack: 'shop', key: 'data', serverName: 'web-2', usable: false }];

      configure();
      const { page, fixture } = render(SwarmStackVolumesModalComponent, {
        open: true,
        volumes: [stackVolume({ question: 'renamed', kept })],
        nodes: swarmDetail().nodes,
        saveLabel: 'Save',
      });

      fixture.detectChanges();
      expect(byId(document.body, 'container-swarm-stack-volume-unusable')?.textContent).toContain('shop_data (web-2)');
      expect(document.body.querySelector('option[value="vol-9"]')).toBeNull();
      expect(page.valid()).toBe(false);
      page.rows()[0].data = page.startEmpty;
      page.revision.set(1);
      expect(page.valid()).toBe(true);
    });

    it('volumes: offers what the state allows', () => {
      configure();
      const { page, el, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });
      const question = { state: 'outdated' as const, reason: 'older_data' as const, itemIds: ['item-1'] };
      const menu = (overrides: Parameters<typeof swarmVolume>[0]) =>
        page.rowMenu(swarmVolume(overrides)).map(({ id }) => id);

      expect(menu({})).toEqual(['details', 'move']);
      expect(menu({ state: 'missing', question })).toEqual(['details', 'decide', 'move']);
      expect(menu({ state: 'outdated', question })).toEqual(['details', 'accept', 'move']);
      expect(menu({ state: 'question', placedAt: null, question })).toEqual(['details', 'decide']);
      expect(menu({ state: 'failed', placedAt: null })).toEqual(['details']);
      expect(menu({ perServer: true })).toEqual(['details']);
      expect(menu({ state: 'moving' })).toEqual(['details', 'move', 'cancel-move']);
      // Locked on the old server already.
      expect(menu({ state: 'moving', copies: [{ ...swarmVolume().copies[0], state: 'retired' }] })).toEqual([
        'details',
        'move',
      ]);
      // Waits for a server that may be gone.
      expect(menu({ state: 'copying', placedAt: null })).toEqual(['details', 'move']);
      expect(menu({ state: 'waiting', reason: 'deleting', services: [] })).toEqual(['details']);

      // Never started, and its stack is gone: it can always be deleted, and nothing else helps.
      for (const state of ['copying', 'moving', 'question', 'failed'] as const) {
        expect(menu({ state, placedAt: null, services: [], copies: [] })).toEqual(['details', 'delete']);
      }

      expect(menu({ state: 'moving', services: [] })).toEqual(['details', 'move', 'cancel-move']);

      page.onRowAction(swarmVolume({ state: 'moving' }), 'cancel-move');
      expect(api['moveVolume']).toHaveBeenCalledWith(SWARM_ID, 'vol-1', { itemId: 'item-1', data: 'current' }, false);

      page.onRowAction(page.volumes()[0], 'details');
      fixture.detectChanges();
      expect(byId(el, 'container-swarm-volume-copy')?.textContent).toContain('web-1: in use');
      page.onRowAction(swarmVolume({ state: 'outdated', question }), 'accept');
      expect(api['decideVolume']).not.toHaveBeenCalled();
      page.accept();
      expect(api['decideVolume']).toHaveBeenCalledWith(SWARM_ID, 'vol-1', { action: 'accept', question }, false);
    });

    it('volumes: shows when a copy was restored and how old the backup is', () => {
      const [copy] = swarmVolume().copies;

      api['volumes'].mockReturnValue(
        of([
          swarmVolume({
            copies: [{ ...copy, restoredAt: '2026-12-31T09:00:00.000Z', backupAt: '2026-12-30T01:00:00.000Z' }],
          }),
        ]),
      );
      configure();
      const { page, el, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

      page.toggle(page.volumes()[0]);
      fixture.detectChanges();
      expect(byId(el, 'container-swarm-volume-restored')?.textContent).toMatch(/\(restored .+, backup of .+\)/);
    });

    describe('volumes: deleting data', () => {
      const deletion = (over: object = {}) => ({
        id: 'vol-1',
        key: 'data',
        kind: 'named',
        path: null,
        entry: true,
        copies: [{ itemId: 'item-1', serverName: 'web-1', lastUsedAt: '2026-12-30T01:00:00.000Z', serverGone: false }],
        skipped: [],
        directory: '/x/vol-1',
        ...over,
      });
      const refuse = (body: object) => throwError(() => ({ status: 409, error: body }));
      const asks = (confirm: string, over: object = {}) =>
        refuse({ code: 'CONTAINER_SWARM_VOLUME_DELETE', confirm, volumes: [deletion(over)] });

      it('is offered for unused volumes and old copies only', () => {
        configure();
        const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });
        const [copy] = swarmVolume().copies;
        const offered = (over: Parameters<typeof swarmVolume>[0]) =>
          page.rowMenu(swarmVolume(over)).some(({ id, danger }) => id === 'delete' && danger);

        expect(offered({})).toBe(false);
        expect(offered({ services: [] })).toBe(true);
        expect(offered({ services: [], state: 'moving' })).toBe(false);
        expect(offered({ copies: [copy, { ...copy, state: 'retired' }] })).toBe(true);
      });

      it('shows what goes, and again when it changed, before it deletes', () => {
        api['deleteVolume'].mockReturnValueOnce(asks('one')).mockReturnValueOnce(asks('two', { entry: false }));
        configure();
        const { page, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

        page.onRowAction(page.volumes()[0], 'delete');
        fixture.detectChanges();
        expect(api['deleteVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', false, undefined);
        expect(page.deletionText()).toMatch(/^The data of data is deleted for good\. This cannot be undone\./);
        expect(page.deletionText()).toContain('A container that mounts a folder above it does not prevent this');
        expect(byId(document.body, 'container-swarm-volume-delete-copy')?.textContent).toMatch(
          /web-1 \(last used .+\)/,
        );

        page.confirmDeletion();
        expect(api['deleteVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', false, 'one');
        expect(page.deletionText()).toMatch(/^Something has changed in the meantime.+Only the old data/);
        expect(notify.error).not.toHaveBeenCalled();
        expect(notify.success).not.toHaveBeenCalled();

        page.confirmDeletion();
        expect(api['deleteVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', false, 'two');
        expect(page.deletion()).toBeNull();
        expect(page.volumes()).toEqual([]);
        expect(notify.success).toHaveBeenCalledTimes(1);
      });

      it('says that the data went with a deleted server', () => {
        const copy = { itemId: 'item-1', serverName: null, lastUsedAt: null, serverGone: true };

        api['deleteVolume'].mockReturnValueOnce(asks('one', { copies: [copy] }));
        configure();
        const { page, fixture } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

        page.erase('vol-1');
        fixture.detectChanges();
        expect(page.deletionText()).toBe(
          'The server was deleted, and the data with it. Only the entry in Decabill goes.',
        );
        expect(byId(document.body, 'container-swarm-volume-delete-copy')?.textContent).toContain('was deleted');
      });

      it.each([
        ['unclear', null, 'Docker could not say what uses it, so nothing was deleted. Try again (web-1).'],
        ['set_aside', '/x/.deleted-1.2', 'is in another folder now (/x/.deleted-1.2, web-1).'],
        ['last_copy', null, 'so this may be the only copy left (web-1).'],
      ])('says why nothing was deleted: %s', (reason, usedBy, text) => {
        api['deleteVolume'].mockReturnValueOnce(
          refuse({ code: 'CONTAINER_SWARM_VOLUME_NOT_DELETED', reason, usedBy, serverName: 'web-1' }),
        );
        configure();
        const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

        page.erase('vol-1', 'one');
        expect(JSON.stringify(notify.error.mock.calls)).toContain(text);
      });

      it('names the servers that could not be asked, instead of saying that there is no data', () => {
        const skipped = [{ itemId: 'item-2', serverName: 'web-2' }];

        api['deleteVolume']
          .mockReturnValueOnce(asks('one', { copies: [], skipped }))
          .mockReturnValueOnce(asks('two', { copies: [] }));
        configure();
        const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

        page.erase('vol-1');
        expect(page.deletionText()).toBe(
          'Only the entry in Decabill goes. These servers do not answer or are suspended, and an unfinished copy may stay there in the folder /x/vol-1: web-2.',
        );
        page.erase('vol-1');
        expect(page.deletionText()).toContain('Decabill keeps no data');
      });

      it('says when large data goes on being deleted in the background', () => {
        const [copy] = swarmVolume().copies;

        api['deleteVolume'].mockReturnValueOnce(
          of([swarmVolume({ state: 'waiting', reason: 'deleting', copies: [{ ...copy, state: 'deleting' }] })]),
        );
        configure();
        const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

        page.erase('vol-1', 'one');
        expect(notify.success).toHaveBeenCalledWith('The data is large and is being deleted in the background.');
      });

      it('says that folders of the customer stay, and why nothing was deleted', () => {
        api['deleteVolume']
          .mockReturnValueOnce(asks('one', { kind: 'bind', path: '/srv/db' }))
          .mockReturnValueOnce(
            refuse({ code: 'CONTAINER_SWARM_VOLUME_NOT_DELETED', reason: 'unreachable', serverName: 'web-1' }),
          );
        configure();
        const { page } = render(SwarmVolumesTabComponent, { swarm: swarmDetail() });

        page.erase('vol-1');
        expect(page.deletionText()).toBe(
          'Only the entry in Decabill goes. Your folder /srv/db and everything in it stays.',
        );
        page.confirmDeletion();
        expect(page.volumes()).toHaveLength(1);
        expect(JSON.stringify(notify.error.mock.calls)).toContain(
          'Nothing was reported as deleted. The server or its Docker does not answer (web-1).',
        );
      });
    });

    describe('volumes: the decision', () => {
      const candidates = [{ itemId: 'item-2', serverName: 'web-2', source: 'docker:shop_db', bytes: 2048 }];
      const question = { state: 'question' as const, reason: 'found_data' as const, itemIds: [] };
      const open = () => {
        configure();

        return render(SwarmVolumeDecisionModalComponent, {
          open: true,
          swarmId: SWARM_ID,
          volume: swarmVolume({ state: 'question', reason: 'found_data', candidates, question }),
        });
      };

      it('takes over found data or starts empty after a choice', () => {
        const { page } = open();

        page.save();
        expect(api['decideVolume']).not.toHaveBeenCalled();
        expect(page.candidateLabel(candidates[0])).toContain('shop_db (web-2');
        expect(
          page.candidateLabel({
            itemId: 'item-2',
            serverName: 'web-2',
            source: 'volume:v',
            bytes: null,
            name: 'old_db',
          }),
        ).toBe('old_db (web-2)');
        page.choice.set('0');
        page.save();
        expect(api['decideVolume']).toHaveBeenLastCalledWith(
          SWARM_ID,
          'vol-1',
          { action: 'take_over', question, itemId: 'item-2', source: 'docker:shop_db' },
          false,
        );
        page.choice.set(page.startEmpty);
        page.save();
        expect(api['decideVolume']).toHaveBeenLastCalledWith(
          SWARM_ID,
          'vol-1',
          { action: 'start_empty', question },
          false,
        );
      });

      it('names kept data the volume cannot continue with, without offering it', () => {
        configure();
        const kept = { itemId: 'item-1', serverName: 'web-1', source: 'volume:v', bytes: null, name: 'old_db' };

        render(SwarmVolumeDecisionModalComponent, {
          open: true,
          swarmId: SWARM_ID,
          volume: swarmVolume({
            state: 'question',
            reason: 'kept_data',
            candidates: [{ ...kept, usable: false }, ...candidates],
            question,
          }),
        }).fixture.detectChanges();

        expect(byId(document.body, 'container-swarm-volume-decision-unusable')?.textContent).toContain(
          'old_db (web-1)',
        );
        expect(document.body.querySelector('option[value="0"]')).toBeNull();
        expect(document.body.querySelector('option[value="1"]')).not.toBeNull();
      });

      it('names servers that could not be searched, and answers for exactly these', () => {
        configure();
        const asked = { ...question, unchecked: ['item-1'] };
        const { page, fixture } = render(SwarmVolumeDecisionModalComponent, {
          open: true,
          swarmId: SWARM_ID,
          volume: swarmVolume({
            state: 'question',
            reason: 'found_data',
            candidates,
            unchecked: [{ itemId: 'item-1', serverName: 'web-1' }],
            question: asked,
          }),
        });

        fixture.detectChanges();
        expect(byId(document.body, 'container-swarm-volume-decision-unchecked')?.textContent).toContain('web-1');
        page.choice.set(page.startEmpty);
        page.save();
        expect(api['decideVolume']).toHaveBeenLastCalledWith(
          SWARM_ID,
          'vol-1',
          { action: 'start_empty', question: asked },
          false,
        );
      });

      it('answers what was shown when it opened, not what a refresh brought', () => {
        const { page, fixture } = open();

        fixture.componentRef.setInput('volume', swarmVolume({ state: 'missing', reason: 'folder_empty' }));
        fixture.detectChanges();
        page.choice.set('0');
        page.save();
        expect(api['decideVolume'].mock.calls[0][2]).toMatchObject({ question, source: 'docker:shop_db' });
      });

      it('asks again when the volume waits for something else by now', () => {
        const other = { state: 'missing' as const, reason: 'folder_empty' as const, itemIds: ['item-1'] };
        const refuse = (volume: unknown) =>
          api['decideVolume'].mockReturnValueOnce(
            throwError(() => ({ error: { code: 'CONTAINER_SWARM_VOLUME_CHANGED', message: 'x', volumes: [volume] } })),
          );
        const { page } = open();

        refuse(swarmVolume({ state: 'missing', reason: 'folder_empty', question: other }));
        page.choice.set(page.startEmpty);
        page.save();
        expect(notify.error).toHaveBeenCalled();
        expect(page.open()).toBe(true);
        expect(page.choice()).toBe('');
        expect(page.reason()).toContain('emptied');

        refuse(swarmVolume());
        page.choice.set(page.startEmpty);
        page.save();
        expect(api['decideVolume'].mock.calls[1][2]).toEqual({ action: 'start_empty', question: other });
        expect(page.open()).toBe(false);
      });
    });

    it('volumes: shows what was restored before the move', () => {
      const restored = { id: 'vol-1', key: 'db', restoredAt: '2026-12-31T09:00:00.000Z', backupAt: null };

      api['moveVolume'].mockReturnValueOnce(
        throwError(() => ({
          error: { code: 'CONTAINER_SWARM_VOLUME_RESTORED', message: 'x', confirm: 'token', volumes: [restored] },
        })),
      );
      configure();
      const { page, fixture } = render(SwarmVolumeMoveModalComponent, {
        open: true,
        swarm: swarmDetail(),
        volume: swarmVolume(),
      });

      page.choose('item-2', 'restored');
      page.save();
      fixture.detectChanges();
      expect(page.error()).toBeNull();
      expect(page.restored()?.volumes).toEqual([restored]);
      expect(document.body.textContent).toContain('date of the backup is not known');
      // Another choice is not covered by the answer.
      const { confirm } = page.restored() ?? { confirm: '' };

      page.choose('item-2', 'empty');
      fixture.detectChanges();
      expect(page.restored()).toBeNull();
      expect(byId(document.body, 'container-swarm-volume-move-empty')?.textContent).toContain('without its data');
      page.choose('item-2', 'restored');
      page.restored.set({ volumes: [restored], confirm });
      page.save();
      expect(api['moveVolume'].mock.calls[1][2]).toEqual({ itemId: 'item-2', data: 'restored', confirm: 'token' });
      expect(page.open()).toBe(false);
    });

    it('volumes: moves only with the confirmations the API asks for', () => {
      api['moveVolume'].mockReturnValueOnce(
        throwError(() => ({ error: { code: 'CONTAINER_SWARM_VOLUME_SERVER_OFF', message: 'x' } })),
      );
      api['moveVolume'].mockReturnValueOnce(
        throwError(() => ({ error: { code: 'CONTAINER_SWARM_VOLUME_OLDER', message: 'x' } })),
      );
      configure();
      const { page } = render(SwarmVolumeMoveModalComponent, {
        open: true,
        swarm: swarmDetail(),
        volume: swarmVolume(),
      });

      expect(page.servers().map(({ name }) => name)).toEqual(['web-2']);
      expect(page.asksServerOff()).toBe(false);
      page.itemId.set('item-2');
      expect(page.valid()).toBe(false);
      page.data.set('restored');
      page.save();
      expect(page.asksServerOff()).toBe(true);
      expect(page.error()).toContain('Switch it off');
      page.serverOff.set(true);
      page.save();
      expect(page.asksOlder()).toBe(true);
      expect(page.valid()).toBe(false);
      page.acceptOlder.set(true);
      page.save();
      expect(api['moveVolume']).toHaveBeenLastCalledWith(
        SWARM_ID,
        'vol-1',
        { itemId: 'item-2', data: 'restored', serverOff: true, acceptOlder: true },
        false,
      );
      expect(page.open()).toBe(false);
    });

    it('services: names those whose local data nobody protects', () => {
      api['services'].mockReturnValue(of({ services: [{ ...SWARM_SERVICE, unprotected: true }], collectedAt: '' }));
      configure();
      const { fixture, el } = render(SwarmServicesTabComponent, { swarm: swarmDetail() });

      fixture.detectChanges();
      expect(byId(el, 'container-swarm-unprotected')?.textContent).toContain('shop_web');
    });

    it('stacks: redeploys, removes and opens the limits', () => {
      configure();
      const { page } = render(SwarmStacksTabComponent, { swarm: swarmDetail() });

      page.onRowAction(STACK, 'redeploy');
      expect(api['redeployStack']).toHaveBeenCalled();
      page.onRowAction(STACK, 'remove');
      expect(api['removeStack']).not.toHaveBeenCalled();
      page.confirmRemove();
      expect(api['removeStack']).toHaveBeenCalledWith(SWARM_ID, 'stack-1', false);
      page.onRowAction(STACK, 'limits');
      expect(page.limitsTarget()).toEqual({ kind: 'stack', swarmId: SWARM_ID, stackId: 'stack-1', name: 'shop' });
    });

    it('services: lists, scales, restarts and shows logs', () => {
      configure();
      const { page, el, fixture } = render(SwarmServicesTabComponent, { swarm: swarmDetail() });

      expect(el.textContent).toContain('shop_web');
      page.onRowAction(SWARM_SERVICE, 'tasks');
      fixture.detectChanges();
      expect(byId(el, 'container-swarm-task')?.textContent).toContain('web-1');

      page.onRowAction(SWARM_SERVICE, 'scale');
      page.replicas = '-1';
      expect(page.replicasValid()).toBe(false);
      page.replicas = '5';
      page.scale();
      expect(api['scale']).toHaveBeenCalledWith(SWARM_ID, 'svc-1', 5, false);

      page.onRowAction(SWARM_SERVICE, 'restart');
      page.restart();
      expect(api['restart']).toHaveBeenCalledWith(SWARM_ID, 'svc-1', false);

      page.onRowAction(SWARM_SERVICE, 'logs');
      expect(page.logText()).toBe('listening');
    });

    it('services: asks nothing before the swarm runs', () => {
      configure();
      render(SwarmServicesTabComponent, { swarm: swarmDetail({ state: 'planned', startedAt: null }) });

      expect(api['services']).not.toHaveBeenCalled();
    });

    it('history: names changes and who made them', () => {
      api['history'].mockReturnValue(
        of([
          {
            id: 'c1',
            kind: 'node.joined',
            status: 'done',
            details: { node: 'web-2' },
            error: null,
            actorUserId: null,
            asAdmin: false,
            createdAt: '2026-12-31T08:00:00.000Z',
          },
        ]),
      );
      configure();
      const { el } = render(SwarmHistoryTabComponent, { swarm: swarmDetail() });

      expect(el.textContent).toContain('Server joined');
      expect(el.textContent).toContain('web-2');
      expect(el.textContent).toContain('System');
    });
  });

  describe('server tab', () => {
    const inputs = { subscriptionId: 'sub-1', itemId: 'item-1' };

    it('offers to create and to join a swarm', () => {
      configure();
      const joinable = [{ id: 's2', name: 'other', networkId: 'net-1', networkName: 'backbone', state: 'active' }];
      const { page, el } = render(ServiceSwarmPanelComponent, {
        ...inputs,
        overview: { ...SERVICE_SWARM, joinable },
      });

      expect(byId(el, 'container-manager-swarm-create')).not.toBeNull();
      page.openJoin();
      page.joinRole = 'manager';
      page.join();
      expect(api['addNodes']).toHaveBeenCalledWith('s2', [{ ...inputs, role: 'manager' }], false);
      expect(page.joinOpen()).toBe(false);
    });

    it('leaves a swarm of somebody else alone', () => {
      configure();
      const { el } = render(ServiceSwarmPanelComponent, { ...inputs, overview: SERVICE_SWARM, foreign: true });

      expect(byId(el, 'container-manager-swarm-foreign')).not.toBeNull();
      expect(byId(el, 'container-manager-swarm-create')).toBeNull();
    });

    it('shows the part of the server and its actions', () => {
      configure();
      const swarm = swarmDetail();
      const { page, el } = render(ServiceSwarmPanelComponent, {
        ...inputs,
        overview: { swarm, node: swarm.nodes[1], available: true, joinable: [] },
      });

      expect(byId(el, 'container-manager-swarm-link')?.getAttribute('href')).toBe(`/addons/swarms/${SWARM_ID}`);
      page.act('drain');
      expect(api['nodeAction']).not.toHaveBeenCalled();
      page.confirm();
      expect(api['nodeAction']).toHaveBeenCalledWith(SWARM_ID, 'node-2', 'drain', false, undefined);
    });
  });
});
