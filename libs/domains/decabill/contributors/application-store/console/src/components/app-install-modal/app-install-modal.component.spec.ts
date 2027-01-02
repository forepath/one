import { of, throwError } from 'rxjs';

import {
  api,
  containers,
  inDocument,
  navigate,
  notify,
  offers,
  render,
  settle,
  setup,
} from '../../testing/application-store-views.testing';
import {
  app,
  envField,
  PREVIEW,
  QUESTION,
  SERVER_NAMES,
  SERVER_TARGET,
  stackVolume,
  swarmOverview,
  template,
  withEntry,
} from '../../testing/application-store.testing';
import type { AppEnvField } from '../../types/application-store.types';

import { AppInstallModalComponent } from './app-install-modal.component';

describe('AppInstallModalComponent', () => {
  const wizard = () => render(AppInstallModalComponent, { open: true, app: app() });

  beforeEach(() => setup());

  it('offers a planned swarm and says that the installation waits', () => {
    api['swarmOverview'].mockReturnValue(
      of(swarmOverview({ swarm: { ...swarmOverview().swarm, state: 'planned', started: false } })),
    );
    const { page, fixture } = wizard();

    fixture.detectChanges();
    expect(page.choice.targetKey()).toBe('swarm/swarm-1');
    expect(page.choice.name).toBe('calm-otter');
    expect(page.choice.swarmWaits()).toBe(true);
    expect(inDocument('app-install-waits')).not.toBeNull();
    page.choice.entryChosen(withEntry({ swarm: { ...swarmOverview().swarm, started: false } }));
    page.run.install();
    expect(notify.success).toHaveBeenCalledWith(page.run.t.waitStarted);
  });

  it('prefers a server and installs there without a preview, as before', () => {
    api['targets'].mockReturnValue(of([SERVER_TARGET]));
    const { page } = wizard();

    expect(page.choice.targetKey()).toBe('sub-1/item-1');
    page.run.install();
    expect(api['preview']).not.toHaveBeenCalled();
    expect(api['install'].mock.calls[0][0]).toEqual({ subscriptionId: 'sub-1', itemId: 'item-1' });
    expect(api['install'].mock.calls[0][1]).not.toHaveProperty('volumes');
  });

  it('still offers servers when the API does not know swarms', () => {
    api['targets'].mockReturnValue(of([SERVER_TARGET]));
    api['swarmTargets'].mockReturnValue(throwError(() => ({ status: 404 })));
    const { page } = wizard();

    expect(page.choice.targetKey()).toBe('sub-1/item-1');
    expect(page.choice.swarmTargets()).toEqual([]);
  });

  it('refuses a version that cannot run on the chosen target', () => {
    api['template'].mockReturnValue(of(template({ targets: ['server'] })));
    const { page } = wizard();

    expect(page.choice.unsupported()).toBe(true);
    expect(page.steps()[0].invalid).toBe(true);
  });

  it('warns about missing add-ons; DNS counts once there is an entry server', () => {
    api['template'].mockReturnValue(of(template({ requires: { modules: ['dns-manager', 'interconnect'], host: [] } })));
    const { page } = wizard();

    expect(page.choice.missingModules()).toEqual([]);
    page.choice.entryChosen(withEntry());
    expect(page.choice.missingModules()).toEqual(['dns-manager']);
    expect(page.steps()[2].invalid).toBe(true);
    page.choice.entryChosen(withEntry({ modules: { dnsManager: true, networkManager: false, interconnect: false } }));
    expect(page.choice.missingModules()).toEqual(['interconnect']);
    page.choice.entryChosen(withEntry({ modules: { dnsManager: true, networkManager: false, interconnect: true } }));
    expect(page.steps()[2].invalid).toBe(false);
  });

  it('asks for the entry server and keeps what was typed', () => {
    const { page, fixture } = wizard();

    expect(page.choice.entryMissing()).toBe(true);
    expect(page.steps()[2].invalid).toBe(true);
    page.choice.name = 'my-wiki';
    page.choice.nameChanged();
    page.choice.bindings.http = { web: { enabled: true, kind: 'custom', fqdn: 'wiki.example.com' } };
    page.active.set(2);
    fixture.detectChanges();
    expect(inDocument('app-entry-server-card')).not.toBeNull();

    page.choice.entryChosen(withEntry());
    expect(page.choice.name).toBe('my-wiki');
    expect(page.choice.bindings.http['web']).toMatchObject({ kind: 'custom', fqdn: 'wiki.example.com' });
    expect(page.steps()[2].invalid).toBe(false);
  });

  it('asks about earlier data before anything is installed', async () => {
    api['swarmOverview'].mockReturnValue(of(withEntry()));
    api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [stackVolume({ question: 'renamed' })] }));
    const { page, fixture } = wizard();

    page.run.install();
    await settle();
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
    expect(api['install']).not.toHaveBeenCalled();
    expect(page.questions.current()?.servers).toEqual(SERVER_NAMES);
    expect(page.run.busy()).toBe(false);
    expect(inDocument('test-volumes')?.textContent).toBe(page.t.install);

    page.run.volumesQuestion()?.confirm([{ key: 'db', startEmpty: true }]);
    expect(api['install'].mock.calls[0][1].volumes).toEqual([{ key: 'db', startEmpty: true }]);
    expect(page.questions.current()).toBeNull();
    expect(page.open()).toBe(false);
  });

  it('asks as well when the question only comes up while saving', async () => {
    api['swarmOverview'].mockReturnValue(of(withEntry()));
    api['install'].mockReturnValueOnce(throwError(() => QUESTION));
    const { page } = wizard();

    page.run.install();
    await settle();
    expect(page.questions.current()?.volumes).toHaveLength(1);
    expect(page.open()).toBe(true);
    expect(page.choice.error()).toBeNull();
  });

  describe('earlier data and empty passwords', () => {
    const secret = (key: string, extra: Partial<AppEnvField> = {}) =>
      envField(key, { required: true, secret: true, generated: true, ...extra });
    const kept = stackVolume({ isNew: false, fixed: true });
    const dialog = () => inDocument('app-install-kept-data');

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

      page.choice.values = { DB_PASSWORD: 'known' };
      page.run.install();
      fixture.detectChanges();
      expect(api['install']).not.toHaveBeenCalled();
      expect(page.run.busy()).toBe(false);
      expect(page.run.keptData()?.fields.map(({ key }) => key)).toEqual(['ADMIN_TOKEN']);
      expect(dialog()?.textContent).toContain('Label ADMIN_TOKEN');
      expect(dialog()?.textContent).not.toContain('Label DB_PASSWORD');
    });

    it('does not stop when all passwords are entered', () => {
      const { page } = wizard();

      page.choice.values = { DB_PASSWORD: 'known', ADMIN_TOKEN: 'known' };
      page.run.install();
      expect(page.run.keptData()).toBeNull();
      expect(api['install']).toHaveBeenCalledTimes(1);
    });

    it('does not stop without earlier data', () => {
      api['preview'].mockReturnValue(of({ ...PREVIEW, volumes: [stackVolume({ perServer: true })] }));
      const { page } = wizard();

      page.run.install();
      expect(page.run.keptData()).toBeNull();
      expect(api['install']).toHaveBeenCalledTimes(1);
    });

    it('goes back to the fields and keeps the input', () => {
      const { page, fixture } = wizard();

      page.choice.name = 'my-wiki';
      page.choice.nameChanged();
      page.choice.values = { DB_PASSWORD: 'known' };
      page.active.set(3);
      page.run.install();
      fixture.detectChanges();
      page.enterPasswords();
      fixture.detectChanges();
      expect(page.open()).toBe(true);
      expect(page.active()).toBe(1);
      expect(page.openAdvanced()).toBe(true);
      expect(page.choice.name).toBe('my-wiki');
      expect(page.choice.values).toEqual({ DB_PASSWORD: 'known' });
      expect(api['install']).not.toHaveBeenCalled();

      page.choice.values['ADMIN_TOKEN'] = 'known';
      page.run.install();
      expect(api['install'].mock.calls[0][1].values).toEqual({ DB_PASSWORD: 'known', ADMIN_TOKEN: 'known' });
    });

    it('continues only once and does not stop again after an error', () => {
      api['install'].mockReturnValueOnce(throwError(() => ({ status: 500 })));
      const { page } = wizard();

      page.run.install();
      page.run.installAnyway();
      page.run.installAnyway();
      expect(api['install']).toHaveBeenCalledTimes(1);
      expect(page.choice.error()).not.toBeNull();

      page.run.install();
      expect(page.run.keptData()).toBeNull();
      expect(api['install']).toHaveBeenCalledTimes(2);
    });

    it('stops again for another name', () => {
      api['install'].mockReturnValueOnce(throwError(() => ({ status: 500 })));
      const { page } = wizard();

      page.run.install();
      page.run.installAnyway();
      page.choice.name = 'other';
      page.run.install();
      expect(page.run.keptData()).not.toBeNull();
    });

    it('still asks the open questions about volumes afterwards', async () => {
      api['preview'].mockReturnValue(
        of({ ...PREVIEW, volumes: [kept, stackVolume({ key: 'files', question: 'renamed' })] }),
      );
      const { page } = wizard();

      page.run.install();
      expect(page.questions.current()).toBeNull();
      page.run.installAnyway();
      await settle();
      expect(page.questions.current()?.volumes).toHaveLength(2);
      expect(api['install']).not.toHaveBeenCalled();
    });
  });

  it('hands a customized application over to the stacks of the swarm', async () => {
    api['swarmOverview'].mockReturnValue(of(withEntry()));
    const { page } = wizard();

    page.run.customize();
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

    page.run.customize();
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

    page.run.install();
    await settle();
    expect([page.questions.current(), page.run.busy(), page.open()]).toEqual([null, false, true]);
    expect(page.choice.error()).not.toBeNull();
    page.run.customize();
    await settle();
    expect([page.open(), page.run.busy()]).toEqual([true, false]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('only lists applications that fit the given swarm', () => {
    const { page } = render(AppInstallModalComponent, { open: true, target: { swarmId: 'swarm-1' } });

    expect(page.choice.visibleApps().map(({ name }) => name)).toEqual(['wiki']);
    expect(api['swarmTargets']).not.toHaveBeenCalled();
  });
});
