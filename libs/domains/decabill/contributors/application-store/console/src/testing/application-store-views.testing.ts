import { Component, EnvironmentInjector, EventEmitter, type Type } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { CONTAINER_MANAGER_CONSOLE } from '@decabill/container-manager-api';
import { CONTRIBUTOR_OFFERS, CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { of } from 'rxjs';

import { APP_STORE_ADMIN_ROUTE_DATA_KEY } from '../constants/application-store.constants';
import { ApplicationStoreService } from '../services/application-store.service';
import { AppCatalogFacade } from '../state/app-catalog/app-catalog.facade';
import { AppInstallationsFacade } from '../state/app-installations/app-installations.facade';
import { AppRepositoriesFacade } from '../state/app-repositories/app-repositories.facade';

import {
  app,
  installation,
  PREVIEW,
  repository,
  SERVER_NAMES,
  SERVER_OVERVIEW,
  SWARM_TARGET,
  swarmOverview,
  template,
  withEntry,
} from './application-store.testing';

class TestVolumesDialogComponent {}

class TestCustomerSelectComponent {
  readonly selectedUserIdChange = new EventEmitter<string>();
}

// Decorated by call: these only stand in for parts of the console, without files of their own.
Component({
  selector: 'decabill-test-volumes-dialog',
  template: '@if (context) {<i data-testid="test-volumes">{{ context.saveLabel }}</i>}',
  inputs: ['context'],
})(TestVolumesDialogComponent);
Component({
  selector: 'decabill-test-customer-select',
  template: '<input [id]="inputId" [value]="selectedUserId" />',
  inputs: ['inputId', 'selectedUserId'],
  outputs: ['selectedUserIdChange'],
})(TestCustomerSelectComponent);

/** Answers of the service behind the facades. */
export const api: Record<string, jest.Mock> = {};
export const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
export const navigate = jest.fn().mockResolvedValue(true);
/** What the Containers add-on offers. */
export const containers = { offerProject: jest.fn(), offerStack: jest.fn(), listServerNames: jest.fn() };
export const offers = { find: jest.fn(), findDialog: jest.fn() };

/** Providers of a tab or page, with answers that a test can change in `api`. */
export function setup(providers: unknown[] = [], adminMode = false): void {
  jest.clearAllMocks();
  Object.assign(api, {
    catalog: jest.fn(() => of([app(), app({ name: 'agent', title: { en: 'Agent' }, targets: undefined })])),
    template: jest.fn(() => of(template())),
    icon: jest.fn(() => of(new Blob(['<svg/>']))),
    targets: jest.fn(() => of([])),
    swarmTargets: jest.fn(() => of([SWARM_TARGET])),
    installations: jest.fn(() => of([installation()])),
    overview: jest.fn(() => of(SERVER_OVERVIEW)),
    hostOptions: jest.fn(() => of({ addresses: [], networks: [], resources: null, suggestedName: 'free-name' })),
    swarmOverview: jest.fn(() => of(swarmOverview())),
    setWebEntry: jest.fn(() => of(withEntry())),
    preview: jest.fn(() => of({ ...PREVIEW, volumes: [] })),
    install: jest.fn(() => of(installation())),
    reveal: jest.fn(() => of(installation())),
    change: jest.fn(() => of(installation())),
    update: jest.fn(() => of(installation())),
    redeploy: jest.fn(() => of(installation())),
    remove: jest.fn(() => of(installation())),
    operations: jest.fn(() => of([])),
    repositories: jest.fn(() => of([repository()])),
    createRepository: jest.fn(() => of(repository())),
    changeRepository: jest.fn(() => of(repository())),
    deleteRepository: jest.fn(() => of(undefined)),
    syncRepository: jest.fn(() => of({ status: 'ok', error: null, apps: 1, versions: 1, installable: 1 })),
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      AppCatalogFacade,
      AppInstallationsFacade,
      AppRepositoriesFacade,
      { provide: ApplicationStoreService, useValue: api },
      { provide: CONTRIBUTOR_OFFERS, useValue: offers },
      { provide: CUSTOMER_SELECT, useValue: TestCustomerSelectComponent },
      { provide: NOTIFY, useValue: notify },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { data: adminMode ? { [APP_STORE_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
      },
      ...(providers as never[]),
    ],
  });
  containers.listServerNames.mockResolvedValue(SERVER_NAMES);
  offers.find.mockImplementation(async (offer) => (offer === CONTAINER_MANAGER_CONSOLE ? containers : null));
  offers.findDialog.mockResolvedValue({
    component: TestVolumesDialogComponent,
    environmentInjector: TestBed.inject(EnvironmentInjector),
  });
  TestBed.inject(Router).navigate = navigate;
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

/** Lets promises of the offers settle. */
export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** Dialogs are attached to the document, not to the component. */
export const inDocument = (testId: string): HTMLElement | null =>
  document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
