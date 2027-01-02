import '@angular/localize/init';

import { Component, EnvironmentInjector, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { CONTAINER_MANAGER_CONSOLE, type SwarmVolumesQuestion } from '@decabill/container-manager-api';
import { CONTRIBUTOR_OFFERS } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { AppInstallModalComponent } from './app-install-modal/app-install-modal.component';
import { AppInstallationSettingsModalComponent } from './app-installation-settings-modal/app-installation-settings-modal.component';
import { AppInstallationsTableComponent } from './app-installations-table/app-installations-table.component';
import { AppStoreCatalogPageComponent } from './app-store-catalog-page/app-store-catalog-page.component';
import { AppStoreSwarmTabComponent } from './app-store-swarm-tab/app-store-swarm-tab.component';
import { AppStoreTabComponent } from './app-store-tab/app-store-tab.component';
import { AppWebEntryModalComponent } from './app-web-entry-modal/app-web-entry-modal.component';
import { ApplicationStoreService } from './application-store.service';
import { app, installation, stackVolume, swarmOverview, template, withEntry } from './application-store.test-fixtures';
import type { AppEnvField, AppStoreSwarmTarget } from './application-store.types';

const SWARM_TARGET: AppStoreSwarmTarget = {
  swarmId: 'swarm-1',
  name: 'production',
  state: 'planned',
  available: true,
  blocker: null,
  compatible: true,
  webEntry: false,
};
const SERVER_TARGET = {
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  label: 'web-1',
  osImage: null,
  compatible: true,
  modules: { dnsManager: false, networkManager: false, interconnect: false },
};
const SERVER_OVERVIEW = {
  installations: [],
  modules: SERVER_TARGET.modules,
  serviceFqdn: 'web-1.example.com',
  serviceHostnameUsedBy: null,
  dnsGrants: [],
  randomHostnames: false,
  limits: { maxInstallations: 5 },
};
const QUESTION = {
  error: { code: 'CONTAINER_SWARM_VOLUME_QUESTION', volumes: [stackVolume({ question: 'renamed' })] },
};
const PREVIEW = {
  name: 'docs',
  project: 'docs',
  composeYaml: 'services: {}',
  env: 'A=b',
  origin: 'x',
  warnings: ['n'],
};

/** Stands in for the dialog of the Containers add-on. */
@Component({
  selector: 'framework-test-volumes-dialog',
  template: '@if (context(); as question) {<i data-testid="test-volumes">{{ question.saveLabel }}</i>}',
})
class TestVolumesDialogComponent {
  readonly context = input<SwarmVolumesQuestion | null>(null);
}

const SERVER_NAMES = [
  { itemId: 'item-1', name: 'web-1' },
  { itemId: 'item-2', name: 'web-2' },
];
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('applications in swarms', () => {
  const notify = { success: jest.fn(), error: jest.fn() };
  let api: Record<string, jest.Mock>;
  let navigate: jest.SpyInstance;
  const containers = { offerProject: jest.fn(), offerStack: jest.fn(), listServerNames: jest.fn() };
  const offers = { find: jest.fn(), findDialog: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    api = {
      catalog: jest.fn(() => of([app(), app({ name: 'agent', title: { en: 'Agent' }, targets: undefined })])),
      template: jest.fn(() => of(template())),
      targets: jest.fn(() => of([])),
      swarmTargets: jest.fn(() => of([SWARM_TARGET])),
      overview: jest.fn(() => of(SERVER_OVERVIEW)),
      hostOptions: jest.fn(() => of({ addresses: [], networks: [], resources: null, suggestedName: 'free-name' })),
      swarmOverview: jest.fn(() => of(swarmOverview())),
      setWebEntry: jest.fn(() => of(withEntry())),
      preview: jest.fn(() => of({ ...PREVIEW, volumes: [] })),
      install: jest.fn(() => of(installation())),
      change: jest.fn(() => of(installation())),
      update: jest.fn(() => of(installation())),
      redeploy: jest.fn(() => of(installation())),
      operations: jest.fn(() => of([])),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ApplicationStoreService, useValue: api },
        { provide: CONTRIBUTOR_OFFERS, useValue: offers },
        { provide: NotifyService, useValue: notify },
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} } } },
      ],
    });
    containers.listServerNames.mockResolvedValue(SERVER_NAMES);
    offers.find.mockImplementation(async (offer) => (offer === CONTAINER_MANAGER_CONSOLE ? containers : null));
    offers.findDialog.mockResolvedValue({
      component: TestVolumesDialogComponent,
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  function render<T>(component: new (...args: never[]) => T, inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(component as never) as ComponentFixture<T>;

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  const wizard = () => render(AppInstallModalComponent, { open: true, app: app() });

  describe('install wizard', () => {
    it('offers a planned swarm and says that the installation waits', () => {
      api['swarmOverview'].mockReturnValue(
        of(swarmOverview({ swarm: { ...swarmOverview().swarm, state: 'planned', started: false } })),
      );
      const { page, fixture } = wizard();

      fixture.detectChanges();
      expect(page.targetKey()).toBe('swarm/swarm-1');
      expect(page.name).toBe('calm-otter');
      expect(page.swarmWaits()).toBe(true);
      expect(page.swarmHint(SWARM_TARGET)).toBe(' (not started yet)');
      expect(page.swarmHint({ ...SWARM_TARGET, blocker: 'store_missing' })).toContain('no server with');
      expect(document.body.querySelector('[data-testid="app-install-waits"]')).not.toBeNull();
      page.entryChosen(withEntry({ swarm: { ...swarmOverview().swarm, started: false } }));
      page.install();
      expect(notify.success).toHaveBeenCalledWith(page.t.waitStarted);
    });

    it('prefers a server and installs there without a preview, as before', () => {
      api['targets'].mockReturnValue(of([SERVER_TARGET]));
      const { page } = wizard();

      expect(page.targetKey()).toBe('sub-1/item-1');
      page.install();
      expect(api['preview']).not.toHaveBeenCalled();
      expect(api['install'].mock.calls[0][0]).toEqual({ subscriptionId: 'sub-1', itemId: 'item-1' });
      expect(api['install'].mock.calls[0][1]).not.toHaveProperty('volumes');
    });

    it('still offers servers when the API does not know swarms', () => {
      api['targets'].mockReturnValue(of([SERVER_TARGET]));
      api['swarmTargets'].mockReturnValue(throwError(() => ({ status: 404 })));
      const { page } = wizard();

      expect(page.targetKey()).toBe('sub-1/item-1');
      expect(page.swarmTargets()).toEqual([]);
    });

    it('refuses a version that cannot run on the chosen target', () => {
      api['template'].mockReturnValue(of(template({ targets: ['server'] })));
      const { page } = wizard();

      expect(page.unsupported()).toBe(true);
      expect(page.steps()[0].invalid).toBe(true);
    });

    it('warns about missing add-ons; DNS counts once there is an entry server', () => {
      api['template'].mockReturnValue(
        of(template({ requires: { modules: ['dns-manager', 'interconnect'], host: [] } })),
      );
      const { page } = wizard();

      expect(page.missingModules()).toEqual([]);
      page.entryChosen(withEntry());
      expect(page.missingModules()).toEqual(['dns-manager']);
      expect(page.steps()[2].invalid).toBe(true);
      page.entryChosen(withEntry({ modules: { dnsManager: true, networkManager: false, interconnect: false } }));
      expect(page.missingModules()).toEqual(['interconnect']);
      page.entryChosen(withEntry({ modules: { dnsManager: true, networkManager: false, interconnect: true } }));
      expect(page.steps()[2].invalid).toBe(false);
    });

    it('asks for the entry server and keeps what was typed', () => {
      const { page, fixture } = wizard();

      expect(page.entryMissing()).toBe(true);
      expect(page.steps()[2].invalid).toBe(true);
      page.name = 'my-wiki';
      page.nameChanged();
      page.bindings.http = { web: { enabled: true, kind: 'custom', fqdn: 'wiki.example.com' } };
      page.active.set(2);
      fixture.detectChanges();
      expect(document.body.querySelector('[data-testid="app-entry-server-card"]')).not.toBeNull();

      page.entryChosen(withEntry());
      expect(page.name).toBe('my-wiki');
      expect(page.bindings.http['web']).toMatchObject({ kind: 'custom', fqdn: 'wiki.example.com' });
      expect(page.steps()[2].invalid).toBe(false);
    });

    it('asks about earlier data before anything is installed', async () => {
      api['swarmOverview'].mockReturnValue(of(withEntry()));
      api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [stackVolume({ question: 'renamed' })] }));
      const { page, fixture } = wizard();

      page.install();
      await settle();
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      expect(api['install']).not.toHaveBeenCalled();
      expect(page.questions.current()?.servers).toEqual(SERVER_NAMES);
      expect(page.busy()).toBe(false);
      expect(document.body.querySelector('[data-testid="test-volumes"]')?.textContent).toBe(page.t.install);

      page.volumesQuestion()?.confirm([{ key: 'db', startEmpty: true }]);
      expect(api['install'].mock.calls[0][1].volumes).toEqual([{ key: 'db', startEmpty: true }]);
      expect(page.questions.current()).toBeNull();
      expect(page.open()).toBe(false);
    });

    it('asks as well when the question only comes up while saving', async () => {
      api['swarmOverview'].mockReturnValue(of(withEntry()));
      api['install'].mockReturnValueOnce(throwError(() => QUESTION));
      const { page } = wizard();

      page.install();
      await settle();
      expect(page.questions.current()?.volumes).toHaveLength(1);
      expect(page.open()).toBe(true);
      expect(page.error()).toBeNull();
    });

    describe('earlier data and empty passwords', () => {
      const secret = (key: string, extra: Partial<AppEnvField> = {}): AppEnvField => ({
        key,
        label: { en: `Label ${key}` },
        description: null,
        type: 'string',
        options: [],
        required: true,
        secret: true,
        editable: 'always',
        generated: true,
        defaultValue: null,
        derived: false,
        pattern: null,
        minLength: null,
        maxLength: null,
        when: null,
        ...extra,
      });
      const kept = stackVolume({ isNew: false, fixed: true });
      const dialog = () => document.body.querySelector('[data-testid="app-install-kept-data"]');

      beforeEach(() => {
        api['swarmOverview'].mockReturnValue(of(withEntry()));
        api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [kept] }));
        api['template'].mockReturnValue(
          of(
            template({
              env: [
                secret('DB_PASSWORD'),
                secret('ADMIN_TOKEN', { editable: 'advanced' }),
                secret('SEED', { editable: 'never' }),
              ],
            }),
          ),
        );
      });

      it('stops and names the empty fields', () => {
        const { page, fixture } = wizard();

        page.values = { DB_PASSWORD: 'known' };
        page.install();
        fixture.detectChanges();
        expect(api['install']).not.toHaveBeenCalled();
        expect(page.busy()).toBe(false);
        expect(page.keptData()?.fields.map(({ key }) => key)).toEqual(['ADMIN_TOKEN']);
        expect(dialog()?.textContent).toContain('Label ADMIN_TOKEN');
        expect(dialog()?.textContent).not.toContain('Label DB_PASSWORD');
      });

      it('does not stop when all passwords are entered', () => {
        const { page } = wizard();

        page.values = { DB_PASSWORD: 'known', ADMIN_TOKEN: 'known' };
        page.install();
        expect(page.keptData()).toBeNull();
        expect(api['install']).toHaveBeenCalledTimes(1);
      });

      it('does not stop without earlier data', () => {
        api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [stackVolume({ perServer: true })] }));
        const { page } = wizard();

        page.install();
        expect(page.keptData()).toBeNull();
        expect(api['install']).toHaveBeenCalledTimes(1);
      });

      it('goes back to the fields and keeps the input', () => {
        const { page, fixture } = wizard();

        page.name = 'my-wiki';
        page.nameChanged();
        page.values = { DB_PASSWORD: 'known' };
        page.active.set(3);
        page.install();
        fixture.detectChanges();
        page.enterPasswords();
        fixture.detectChanges();
        expect(page.open()).toBe(true);
        expect(page.active()).toBe(1);
        expect(page.openAdvanced()).toBe(true);
        expect(page.name).toBe('my-wiki');
        expect(page.values).toEqual({ DB_PASSWORD: 'known' });
        expect(api['install']).not.toHaveBeenCalled();

        page.values['ADMIN_TOKEN'] = 'known';
        page.install();
        expect(api['install'].mock.calls[0][1].values).toEqual({ DB_PASSWORD: 'known', ADMIN_TOKEN: 'known' });
      });

      it('continues only once and does not stop again after an error', () => {
        api['install'].mockReturnValueOnce(throwError(() => ({ status: 500 })));
        const { page } = wizard();

        page.install();
        page.installAnyway();
        page.installAnyway();
        expect(api['install']).toHaveBeenCalledTimes(1);
        expect(page.error()).not.toBeNull();

        page.install();
        expect(page.keptData()).toBeNull();
        expect(api['install']).toHaveBeenCalledTimes(2);
      });

      it('stops again for another name', () => {
        api['install'].mockReturnValueOnce(throwError(() => ({ status: 500 })));
        const { page } = wizard();

        page.install();
        page.installAnyway();
        page.name = 'other';
        page.install();
        expect(page.keptData()).not.toBeNull();
      });

      it('still asks the open questions about volumes afterwards', async () => {
        api['preview'].mockReturnValue(
          of({ ...PREVIEW, volumes: [kept, stackVolume({ key: 'files', question: 'renamed' })] }),
        );
        const { page } = wizard();

        page.install();
        expect(page.questions.current()).toBeNull();
        page.installAnyway();
        await settle();
        expect(page.questions.current()?.volumes).toHaveLength(2);
        expect(api['install']).not.toHaveBeenCalled();
      });
    });

    it('hands a customized application over to the stacks of the swarm', async () => {
      api['swarmOverview'].mockReturnValue(of(withEntry()));
      const { page } = wizard();

      page.customize();
      await settle();
      expect(navigate).toHaveBeenCalledWith(['/addons', 'swarms', 'swarm-1'], { queryParams: { tab: 'stacks' } });
      expect(containers.offerStack).toHaveBeenCalledWith({
        swarmId: 'swarm-1',
        name: 'docs',
        composeYaml: 'services: {}',
        env: 'A=b',
        origin: 'x',
        notes: ['n'],
      });
    });

    it('hands a customized application over to the editor of the service', async () => {
      api['targets'].mockReturnValue(of([SERVER_TARGET]));
      const { page } = wizard();

      page.customize();
      await settle();
      expect(containers.offerProject).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionId: 'sub-1', itemId: 'item-1', name: 'docs' }),
      );
      expect(navigate.mock.calls[0][0]).toEqual([
        '/',
        'subscriptions',
        'sub-1',
        'services',
        'item-1',
        'container-manager',
      ]);
    });

    it('stays open with an error when the Containers add-on cannot be asked', async () => {
      api['swarmOverview'].mockReturnValue(of(withEntry()));
      api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [stackVolume({ question: 'renamed' })] }));
      offers.find.mockResolvedValue(null);
      offers.findDialog.mockResolvedValue(null);
      const { page } = wizard();

      page.install();
      await settle();
      expect([page.questions.current(), page.busy(), page.open()]).toEqual([null, false, true]);
      expect(page.error()).not.toBeNull();
      page.customize();
      await settle();
      expect([page.open(), page.busy()]).toEqual([true, false]);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('only lists applications that fit the given swarm', () => {
      const { page } = render(AppInstallModalComponent, { open: true, target: { swarmId: 'swarm-1' } });

      expect(page.visibleApps().map(({ name }) => name)).toEqual(['wiki']);
      expect(api['swarmTargets']).not.toHaveBeenCalled();
    });
  });

  describe('applications tab', () => {
    it('shows installations, open volumes and the entry server', () => {
      api['swarmOverview'].mockReturnValue(
        of(withEntry({ installations: [installation({ swarm: { ...installation().swarm!, openVolumes: 2 } })] })),
      );
      const { page, el, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

      fixture.detectChanges();
      expect(api['swarmOverview']).toHaveBeenCalledWith('swarm-1', false);
      expect(el.querySelector('[data-testid="app-store-open-volumes"]')?.getAttribute('href')).toBe(
        '/addons/swarms/swarm-1?tab=volumes',
      );
      expect(el.querySelector('[data-testid="app-store-web-entry"]')).not.toBeNull();
      expect(page.canInstall()).toBe(true);
      fixture.destroy();
    });

    it('explains why nothing can be installed or changed', () => {
      api['swarmOverview'].mockReturnValue(of(swarmOverview({ blocker: 'store_missing' })));
      const { page, el, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

      fixture.detectChanges();
      expect(page.canInstall()).toBe(false);
      expect(el.querySelector('[data-testid="app-store-swarm-blocked"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="app-store-swarm-install"]')).toBeNull();
      fixture.destroy();
    });

    it('warns about a problem of the entry server', () => {
      const overview = withEntry();

      overview.webEntry.servers[0] = { ...overview.webEntry.servers[0], state: 'problem', problem: 'left_swarm' };
      api['swarmOverview'].mockReturnValue(of(overview));
      const { page, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

      expect(page.entryProblem()).toContain('web-1: not in the swarm any more');
      fixture.destroy();
    });

    it('says that the web addresses are down and offers another entry server', () => {
      const overview = withEntry();

      overview.webEntry.servers[0] = { ...overview.webEntry.servers[0], state: 'problem', problem: 'unreachable' };
      api['swarmOverview'].mockReturnValue(of(overview));
      const { page, el, fixture } = render(AppStoreSwarmTabComponent, { recordId: 'swarm-1' });

      fixture.detectChanges();
      expect(el.querySelector('[data-testid="app-store-entry-down"]')?.textContent).toContain('web-1');
      expect(el.querySelector('[data-testid="app-store-entry-problem"]')).toBeNull();
      el.querySelector<HTMLElement>('[data-testid="app-store-entry-down-choose"] button')?.click();
      fixture.detectChanges();
      expect(page.entryOpen()).toBe(true);
      expect(document.body.querySelector('[data-testid="app-web-entry-down"]')).not.toBeNull();
      expect(document.body.querySelector('[data-testid="app-web-entry-state"]')?.getAttribute('aria-label')).toBe(
        'Unreachable',
      );
      fixture.destroy();
    });

    it('offers the settings of the new version while an update waits for its containers', () => {
      const row = installation({
        status: 'updating',
        pendingOperation: { id: 'op', kind: 'update', status: 'running', settling: true },
      });

      api['operations'].mockReturnValue(of([{ id: 'op', params: { targetVersion: '2.0.0' } }]));
      api['template'].mockReturnValue(of(template({ version: '2.0.0' })));
      const { page, fixture } = render(AppInstallationSettingsModalComponent, {
        open: true,
        installation: row,
        overview: withEntry(),
      });

      fixture.detectChanges();
      expect(api['template'].mock.calls[0][2]).toBe('2.0.0');
      expect(page.bindings.http).toHaveProperty('web');
      expect(document.body.querySelector('[data-testid="app-installation-settings-settling"]')).not.toBeNull();
      page.save();
      expect(api['change']).toHaveBeenCalledTimes(1);
      fixture.destroy();
    });

    it('updates after the questions about new volumes', async () => {
      const row = installation({ updateAvailable: '2.0.0' });

      api['update'].mockReturnValueOnce(throwError(() => QUESTION));
      const { page } = render(AppInstallationsTableComponent, {
        place: { swarmId: 'swarm-1' },
        overview: withEntry({ installations: [row] }),
        persistKey: 'x',
        testId: 'x',
      });

      page.onRowAction(row, 'update');
      page.confirmUpdate();
      await settle();
      expect(page.questions.current()).not.toBeNull();
      expect(notify.error).not.toHaveBeenCalled();
      page.volumesQuestion()?.confirm([{ key: 'db', startEmpty: true }]);
      expect(api['update']).toHaveBeenLastCalledWith(
        { swarmId: 'swarm-1' },
        'inst-1',
        { version: '2.0.0', volumes: [{ key: 'db', startEmpty: true }] },
        false,
      );
      expect(page.questions.current()).toBeNull();
    });

    it('saves settings after the questions about volumes', async () => {
      api['change'].mockReturnValueOnce(throwError(() => QUESTION));
      const { page } = render(AppInstallationSettingsModalComponent, {
        open: true,
        installation: installation(),
        overview: withEntry(),
      });

      expect(page.hostOptions()?.networks?.[0].name).toBe('swarm-shared');
      page.save();
      await settle();
      expect(page.questions.current()).not.toBeNull();
      page.volumesQuestion()?.confirm([{ key: 'db', startEmpty: true }]);
      expect(api['change'].mock.calls[1][0]).toEqual({ swarmId: 'swarm-1' });
      expect(api['change'].mock.calls[1][2].volumes).toEqual([{ key: 'db', startEmpty: true }]);
      expect(page.open()).toBe(false);
    });
  });

  it('entry server: says what happens to each web address', () => {
    const overview = withEntry();

    overview.webEntry.hostnames = [
      { installationId: 'a', installationName: 'docs', endpoint: 'web', kind: 'custom', fqdn: 'docs.example.com' },
      { installationId: 'b', installationName: 'chat', endpoint: 'web', kind: 'dns', fqdn: 'chat.example.com' },
    ];
    overview.installations = [
      installation({ id: 'a', pendingOperation: { id: 'op', kind: 'install', status: 'running', settling: true } }),
    ];
    overview.entryOptions[1].problem = null;
    const { page, fixture } = render(AppWebEntryModalComponent, { open: true, overview });
    const rows = () =>
      [...document.body.querySelectorAll('[data-testid="app-web-entry-hostname"]')].map((row) => row.textContent);

    fixture.detectChanges();
    expect(rows()[0]).not.toContain('Not reachable');
    page.save();
    expect(api['setWebEntry']).not.toHaveBeenCalled();
    expect(document.body.querySelector('[data-testid="app-web-entry-settling"]')).toBeNull();
    page.selected.set('item-2');
    fixture.detectChanges();
    expect(document.body.querySelector('[data-testid="app-web-entry-settling"]')?.textContent).toContain('docs');
    expect(rows()[0]).toContain('Not reachable until you point');
    expect(rows()[1]).toContain('Stays the same');
    page.save();
    expect(api['setWebEntry']).toHaveBeenCalledWith('swarm-1', ['item-2'], false);
    expect(page.open()).toBe(false);
  });

  it('service tab: loads and lists the applications of the server', () => {
    const row = installation({ swarm: null, target: 'server', subscriptionId: 'sub-1', itemId: 'item-1' });

    api['overview'].mockReturnValue(of({ ...SERVER_OVERVIEW, installations: [row] }));
    const { fixture, page, el } = render(AppStoreTabComponent, { subscriptionId: 'sub-1', itemId: 'item-1' });

    fixture.detectChanges();
    expect(page.canInstall()).toBe(true);
    expect(el.textContent).toContain('docs');
    expect(el.querySelector('[data-testid="app-store-tab-install"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="app-store-web-entry"]')).toBeNull();
  });

  it('catalogue: filters by where applications run', () => {
    const { page } = render(AppStoreCatalogPageComponent);
    const names = (target: typeof page.targetDraft) => {
      page.targetDraft = target;
      page.applyFilters();

      return page.visibleApps().map(({ name }) => name);
    };

    expect(names('')).toEqual(['wiki', 'agent']);
    expect(names('server')).toEqual(['wiki', 'agent']);
    expect(names('swarm')).toEqual(['wiki']);
    expect(names('both')).toEqual(['wiki']);
  });
});
