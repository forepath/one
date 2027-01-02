import { TestBed } from '@angular/core/testing';

import { configureTab } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { ComposeEditorComponent } from './compose-editor.component';
import { ComposeEditorStore } from './compose-editor.store';

describe('ComposeEditorComponent', () => {
  const save = (el: HTMLElement) => byId(el, 'container-manager-compose-save')?.querySelector('button');

  it('saves a new project once its name is valid', async () => {
    const editor = { name: null, loading: false, files: null };
    const { call } = configureTab({ composeEditor$: editor }, true);
    const store = TestBed.inject(ComposeEditorStore);

    store.create();

    const { el, fixture } = render(ComposeEditorComponent, { project: editor });

    expect(save(el)?.disabled).toBe(true);
    store.name.set('blog');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(save(el)?.disabled).toBe(false);
    save(el)?.click();
    expect(call('saveCompose').mock.calls[0].slice(0, 2)).toEqual(['blog', true]);
  });

  it('waits for the files and for a running save', () => {
    const { set } = configureTab({}, true);
    const loading = { name: 'shop', loading: true, files: null };
    const { el, fixture } = render(ComposeEditorComponent, { project: loading });

    expect(el.textContent).toContain('Loading compose files...');
    expect(save(el) ?? null).toBeNull();
    TestBed.inject(ComposeEditorStore).yaml.set('services: {}');
    set('pendingAction$', 'compose:shop');
    fixture.componentRef.setInput('project', { ...loading, loading: false });
    fixture.detectChanges();
    expect(save(el)?.disabled).toBe(true);
  });
});
