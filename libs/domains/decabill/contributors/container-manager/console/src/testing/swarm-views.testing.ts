import { Component, EventEmitter, type Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { CODE_EDITOR, CUSTOMER_SELECT, PAGE_TABS } from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { of } from 'rxjs';

import { ContainerManagerService } from '../services/container-manager.service';
import { ContainerSwarmsService } from '../services/container-swarms.service';
import { ContainerDraftsFacade } from '../state/container-drafts/container-drafts.facade';
import { ContainerLimitsFacade } from '../state/container-limits/container-limits.facade';
import { SwarmWorkloadsFacade } from '../state/swarm-workloads/swarm-workloads.facade';
import { SwarmsFacade } from '../state/swarms/swarms.facade';
import type { SwarmRecovery } from '../types/container-swarms.types';

import { OPTIONS, STACK, SWARM_ID, SWARM_SERVICE, swarmDetail, swarmVolume } from './container-swarms.testing';

/** Stands in for the code editor of the console. */
export class TestEditorComponent {
  readonly valueChange = new EventEmitter<string>();
}

class TestCustomerSelectComponent {
  readonly selectedUserIdChange = new EventEmitter<string>();
}

class TestPageTabComponent {}

// Decorated by call: these only stand in for parts of the console, without files of their own.
Component({
  selector: 'decabill-test-editor',
  template: '<textarea [value]="value" (input)="valueChange.emit($any($event.target).value)"></textarea>',
  inputs: ['value', 'language', 'readOnly', 'editorHeight'],
  outputs: ['valueChange'],
})(TestEditorComponent);
Component({
  selector: 'decabill-test-customer-select',
  template: '<input [id]="inputId" [value]="selectedUserId" />',
  inputs: ['inputId', 'selectedUserId'],
  outputs: ['selectedUserIdChange'],
})(TestCustomerSelectComponent);
Component({
  selector: 'decabill-test-page-tab',
  template: '<i data-testid="extra">{{ recordId }}</i>',
  inputs: ['pageId', 'tabId', 'recordId', 'adminMode'],
})(TestPageTabComponent);

export const RECOVERY: SwarmRecovery = {
  possible: true,
  reason: null,
  managers: [
    { nodeId: 'node-1', name: 'web-1', answers: true, candidate: true, confirm: 'confirm-1' },
    { nodeId: 'node-2', name: 'web-2', answers: false, candidate: false, confirm: null },
  ],
};

/** Answers of the service behind the facades. */
export const api: Record<string, jest.Mock> = {};
export const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
export const navigate = jest.fn().mockResolvedValue(true);

/** Call once per spec: fresh answers for every test, and no errors of Angular meanwhile. */
export function useSwarmViews(): void {
  let errors: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(api, {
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
      findOwnerEmail: jest.fn(() => of('customer@example.com')),
    });
    errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    const messages = errors.mock.calls.map((entry) => entry.join(' '));

    errors.mockRestore();
    expect(messages.filter((message) => message.includes('NG0'))).toEqual([]);
  });
}

/** Providers of the console and of the add-on, with the service replaced. */
export function configure(isAdmin = false, tab = ''): void {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ContainerSwarmsService, useValue: api },
      { provide: ContainerManagerService, useValue: {} },
      ContainerDraftsFacade,
      ContainerLimitsFacade,
      SwarmsFacade,
      SwarmWorkloadsFacade,
      { provide: NOTIFY, useValue: notify },
      { provide: CODE_EDITOR, useValue: async () => TestEditorComponent },
      { provide: CUSTOMER_SELECT, useValue: TestCustomerSelectComponent },
      {
        provide: PAGE_TABS,
        useValue: {
          list: (pageId: string) => (pageId === 'swarms' ? [{ id: 'extra', label: 'Extra' }] : []),
          view: TestPageTabComponent,
        },
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { data: isAdmin ? { containerSwarmsAdmin: true } : {} },
          paramMap: of(convertToParamMap({ swarmId: SWARM_ID })),
          queryParamMap: of(convertToParamMap(tab ? { tab } : {})),
        },
      },
    ],
  });
  jest.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(navigate);
}

export function render<T>(
  component: Type<T>,
  inputs: Record<string, unknown> = {},
): { fixture: ComponentFixture<T>; page: T; el: HTMLElement } {
  const fixture = TestBed.createComponent(component);

  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, el: fixture.nativeElement };
}

export function byId(el: HTMLElement, id: string): Element | null {
  return el.querySelector(`[data-testid="${id}"]`);
}
