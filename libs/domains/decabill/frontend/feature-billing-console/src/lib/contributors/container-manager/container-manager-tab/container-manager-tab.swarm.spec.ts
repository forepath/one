import '@angular/localize/init';

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { ContainerManagerService } from '../container-manager.service';
import type { ContainerManagerContainer, ContainerManagerResourcesResponse } from '../container-manager.types';
import { ContainerManagerFacade } from '../state/container-manager.facade';
import { RESOURCES } from '../state/container-manager.test-fixtures';
import { ContainerSwarmsService } from '../swarms/container-swarms.service';
import { SERVICE_SWARM, swarmDetail } from '../swarms/container-swarms.test-fixtures';

import { ContainerManagerTabComponent } from './container-manager-tab.component';

jest.mock('../../../monaco-editor-wrapper/monaco-editor-wrapper.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  class MonacoEditorWrapperComponent {}

  Component({ selector: 'framework-monaco-editor-wrapper', standalone: true, template: '' })(
    MonacoEditorWrapperComponent,
  );

  return { MonacoEditorWrapperComponent };
});

const GIB = 1024 ** 3;
const HOST = {
  cpus: 2,
  memoryBytes: 4 * GIB,
  limitedCpus: 0,
  limitedMemoryBytes: 5 * GIB,
  unlimitedCount: 1,
  memoryOvercommitted: true,
};

describe('ContainerManagerTabComponent: limits and swarm', () => {
  const swarms = { ofService: jest.fn() };

  function setup(resources: Partial<ContainerManagerResourcesResponse> = {}, overview: unknown = SERVICE_SWARM) {
    const subjects: Record<string, BehaviorSubject<unknown>> = {};
    const calls: Record<string, jest.Mock> = {};
    const initial: Record<string, unknown> = {
      resources$: { ...RESOURCES, ...resources },
      statsHistoryRange$: '1h',
      statsHistoryPoints$: [],
      logLines$: [],
    };
    const facade = new Proxy(
      {},
      {
        get: (_target, key: string) =>
          key.endsWith('$')
            ? (subjects[key] ??= new BehaviorSubject(initial[key] ?? null))
            : (calls[key] ??= jest.fn()),
      },
    );

    swarms.ofService.mockReturnValue(of(overview));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ContainerManagerFacade, useValue: facade },
        { provide: ContainerSwarmsService, useValue: swarms },
        { provide: ContainerManagerService, useValue: {} },
        { provide: NotifyService, useValue: { success: jest.fn(), error: jest.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(ContainerManagerTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;

    return { fixture, tab: fixture.componentInstance, byId: (id: string) => el.querySelector(`[data-testid="${id}"]`) };
  }

  const container = (overrides: Partial<ContainerManagerContainer> = {}) =>
    ({
      ...RESOURCES.containers[0],
      composeProject: null,
      owner: null,
      swarm: null,
      ...overrides,
    }) as ContainerManagerContainer;

  it('shows the swarm group when the server is or can be in a swarm', () => {
    const { byId, tab, fixture } = setup();

    expect(byId('container-manager-row-swarm')?.textContent).toContain('Not in a swarm');
    tab.openSwarm();
    fixture.detectChanges();
    expect(byId('container-manager-swarm-create')).not.toBeNull();
  });

  it('hides the group without Interconnect, except for a swarm somebody else set up', () => {
    expect(setup({}, { ...SERVICE_SWARM, available: false }).byId('container-manager-row-swarm')).toBeNull();
    TestBed.resetTestingModule();
    expect(
      setup({ swarm: 'foreign' }, { ...SERVICE_SWARM, available: false }).byId('container-manager-row-swarm')
        ?.textContent,
    ).toContain('outside of the console');
  });

  it('names the swarm and the role of the server', () => {
    const swarm = swarmDetail();
    const row = setup({}, { ...SERVICE_SWARM, swarm, node: swarm.nodes[1] }).byId('container-manager-row-swarm');

    expect(row?.textContent).toContain('production');
    expect(row?.textContent).toContain('Worker');
  });

  it('warns when the limits add up to more than the server has', () => {
    const { byId } = setup({ host: HOST });

    expect(byId('container-manager-overcommit')).not.toBeNull();
    expect(byId('container-manager-host')?.textContent).toContain('5.0 GB of 4.0 GB, without a limit: 1');
  });

  it('decides where the limits of a container are changed', () => {
    const { tab } = setup();
    const project = RESOURCES.composeProjects[0];

    expect(tab.containerLimitsTarget(container())?.kind).toBe('container');
    expect(tab.containerLimitsTarget(container({ composeProject: project.name }))).toMatchObject({
      kind: 'compose',
      name: project.name,
    });
    expect(tab.containerLimitsTarget(container({ owner: { module: 'x', label: 'X' } }))).toBeNull();
    expect(tab.composeLimitsTarget({ ...project, configFiles: ['a', 'b'] })).toBeNull();
  });

  it('removes a project of an add-on only when it is left over', () => {
    const { tab, byId, fixture } = setup();
    const project = RESOURCES.composeProjects[0];
    const owner = { module: 'application-store', label: 'Applications' };

    expect(tab.composeRemovable({ ...project, owner: null })).toBe(true);
    expect(tab.composeRemovable({ ...project, owner })).toBe(false);
    expect(tab.ownedTitle(owner)).toContain('Change it there');

    const leftOver = { ...project, owner: { ...owner, leftOver: true as const } };

    expect(tab.composeRemovable(leftOver)).toBe(true);
    expect(tab.composeLimitsTarget(leftOver)).toBeNull();
    expect(tab.ownedTitle(leftOver.owner)).toContain('Left over from Applications');
    tab.openRemoveCompose(leftOver);
    fixture.detectChanges();
    expect(tab.removeComposeLeftOver()).toEqual(leftOver.owner);
    expect(byId('container-manager-remove-compose-left-over')?.textContent).toContain('left over from Applications');
    tab.openRemoveCompose({ ...project, owner: null });
    expect(tab.removeComposeLeftOver()).toBeNull();
  });

  it('locks containers of a swarm', () => {
    const { tab } = setup();
    const task = container({ swarm: { stack: 'shop', service: 'shop_web', task: 't' } });

    expect(tab.lockedTitle(task)).toContain('belongs to a swarm');
    expect(tab.lockedTitle(container())).toBeNull();
    expect(tab.containerLimitsTarget(task)).toBeNull();
    expect(tab.containerFacts(task).find(({ key }) => key === 'swarm')?.value).toBe('shop_web');
  });

  it('writes limits next to the usage', () => {
    const { tab } = setup();
    const limited = container({ limits: { cpus: 1.5, memoryBytes: GIB, pids: null } });

    expect([tab.cpuLimitText(limited), tab.memoryLimitText(limited), tab.pidsLimitText(limited)]).toEqual([
      'limit 1.5',
      'limit 1.0 GB',
      'no limit',
    ]);
  });
});
