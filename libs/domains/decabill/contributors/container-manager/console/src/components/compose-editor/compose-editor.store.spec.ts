import { TestBed } from '@angular/core/testing';

import { configureTab } from '../../testing/container-tab.testing';

import { ComposeEditorStore } from './compose-editor.store';

const FILES = { name: 'shop', composeYaml: 'services: { a: {} }', env: 'A=secret', configFiles: ['/srv/c.yaml'] };

describe('ComposeEditorStore', () => {
  it('starts a new project from a template', () => {
    const { call, set } = configureTab({}, true);
    const store = TestBed.inject(ComposeEditorStore);

    store.create();
    expect(call('openComposeEditor')).toHaveBeenCalledWith(null);
    expect([store.envRevealed(), store.pull(), store.origin()]).toEqual([true, true, null]);
    expect(store.yaml()).toContain('nginx:alpine');
    set('composeEditor$', { name: null, loading: false, files: null });
    store.name.set(' blog ');
    store.save();
    expect(call('saveCompose').mock.calls[0]).toEqual([
      'blog',
      true,
      { composeYaml: store.yaml(), env: '', pull: true, renewVolumes: false },
    ]);
  });

  it('starts from a draft with its secrets hidden, and says where it comes from', () => {
    const { call, set } = configureTab({}, true);
    const store = TestBed.inject(ComposeEditorStore);

    store.create({
      subscriptionId: 's1',
      itemId: 'i1',
      name: 'blog',
      composeYaml: 'services: {}',
      env: 'A=secret',
      origin: 'application-store:ghost@1.0.0',
      notes: ['Add a DNS record.'],
    });
    expect([store.envRevealed(), store.notes()]).toEqual([false, ['Add a DNS record.']]);
    set('composeEditor$', { name: null, loading: false, files: null });
    store.save();
    expect(call('saveCompose').mock.calls[0][2]).toMatchObject({ origin: 'application-store:ghost@1.0.0' });
  });

  it('takes the files of a project once, so that changes are not lost', () => {
    const { call, set } = configureTab({}, true);
    const store = TestBed.inject(ComposeEditorStore);

    store.edit('shop');
    expect(call('openComposeEditor')).toHaveBeenCalledWith('shop');
    set('composeEditor$', { name: 'shop', loading: false, files: FILES });
    TestBed.tick();
    expect(store.yaml()).toBe(FILES.composeYaml);
    store.yaml.set('changed');
    set('composeEditor$', { name: 'shop', loading: false, files: { ...FILES } });
    TestBed.tick();
    expect(store.yaml()).toBe('changed');
    set('composeEditor$', null);
    TestBed.tick();
    set('composeEditor$', { name: 'shop', loading: false, files: FILES });
    TestBed.tick();
    expect(store.yaml()).toBe(FILES.composeYaml);
  });

  it('closes, and saves nothing afterwards', () => {
    const { call } = configureTab({}, true);
    const store = TestBed.inject(ComposeEditorStore);

    store.close();
    store.save();
    expect(call('closeComposeEditor')).toHaveBeenCalled();
    expect(call('saveCompose')).not.toHaveBeenCalled();
  });
});
