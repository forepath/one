import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';

import { api, setup } from '../../testing/application-store-views.testing';
import {
  app,
  envField,
  SERVER_TARGET,
  SWARM_TARGET,
  template,
  templatePort,
} from '../../testing/application-store.testing';

import { AppInstallChoiceStore } from './app-install-choice.store';

const SERVER = { subscriptionId: 'sub-1', itemId: 'item-1' };

describe('AppInstallChoiceStore', () => {
  let store: AppInstallChoiceStore;

  beforeEach(() => {
    setup([AppInstallChoiceStore]);
    store = TestBed.inject(AppInstallChoiceStore);
  });

  it('starts with the suggested name and the values of the template', () => {
    api['template'].mockReturnValue(of(template({ env: [envField('SIZE', { defaultValue: 'small' })] })));
    store.reset(app(), SERVER, false);

    expect(store.name).toBe('free-name');
    expect(store.values).toEqual({ SIZE: 'small' });
    expect(store.bindings.http?.['web'].kind).toBe('service');
    expect(store.invalid()).toEqual({ app: false, settings: false, access: false });
    expect(store.request()).toMatchObject({ repositoryId: 'repo-1', app: 'wiki', version: '1.0.0', name: 'free-name' });
  });

  it('keeps a typed name, and refuses a wrong one', () => {
    store.reset(app(), SERVER, false);
    store.name = 'My Wiki';
    store.nameChanged();
    expect([store.nameValid(), store.invalid().app]).toEqual([false, true]);
    store.name = 'ingress';
    store.changed();
    expect(store.nameValid()).toBe(false);
    store.name = 'my-wiki';
    store.changed();
    store.chooseTarget('sub-1/item-1');
    expect([store.nameValid(), store.name]).toEqual([true, 'my-wiki']);
  });

  it('finds applications by words and category', () => {
    store.reset(null, null, false);
    store.appSearch.set('pages AGENT');
    expect(store.visibleApps()).toEqual([]);
    store.appSearch.set('agent');
    expect(store.visibleApps().map(({ name }) => name)).toEqual(['agent']);
    store.appSearch.set('');
    store.appCategory.set('knowledge');
    expect(store.visibleApps()).toHaveLength(2);
    store.appCategory.set('other');
    expect(store.visibleApps()).toEqual([]);
  });

  it('ignores the answer about a version that is not chosen any more', () => {
    store.reset(app(), SERVER, false);
    api['template'].mockReturnValueOnce(NEVER);
    store.chooseVersion('0.9.0');
    expect(store.loading()).toBe(true);
    api['template'].mockReturnValueOnce(of(template({ version: '0.8.0' })));
    store.chooseVersion('0.8.0');
    expect([store.loading(), store.template()?.version]).toEqual([false, '0.8.0']);
  });

  it('offers servers and swarms, and knows which versions fit', () => {
    api['targets'].mockReturnValue(of([SERVER_TARGET]));
    store.reset(app(), null, false);
    const [version] = app().versions;

    expect(store.targetKey()).toBe('sub-1/item-1');
    expect(store.versionFits({ ...version, targets: ['swarm'] })).toBe(false);
    store.chooseTarget(`swarm/${SWARM_TARGET.swarmId}`);
    expect(store.inSwarm()).toBe(true);
    expect(store.versionFits({ ...version, targets: ['swarm'] })).toBe(true);
    store.chooseTarget('unknown');
    expect(store.chosenTarget()).toBeNull();
  });

  it('asks staff for nothing but the given server', () => {
    store.reset(app(), SERVER, true);

    expect(api['targets']).not.toHaveBeenCalled();
    expect(api['overview']).toHaveBeenCalledWith('sub-1', 'item-1', true);
  });

  it('goes on without the addresses of the server, and shows other errors', () => {
    api['hostOptions'].mockReturnValue(throwError(() => ({ status: 500 })));
    api['overview'].mockReturnValue(throwError(() => ({ error: { message: 'gone' } })));
    store.reset(app(), SERVER, false);

    expect(store.hostOptions()?.addresses).toBeNull();
    expect(store.error()).toBe('gone');
  });

  it('sends the chosen ports', () => {
    api['template'].mockReturnValue(of(template({ ports: [templatePort({ default: 'public' })] })));
    store.reset(app(), SERVER, false);

    expect(store.request()?.ports).toEqual({ db: { mode: 'public', hostPort: 5432 } });
  });
});
