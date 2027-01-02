import { TestBed } from '@angular/core/testing';

import { MarkdownTokenEditorComponent } from './markdown-token-editor.component';

const created: { options: { defaultValue: string }; destroy: jest.Mock; setReadonly: jest.Mock }[] = [];
const listeners: ((context: unknown, markdown: string, previous: string) => void)[] = [];

jest.mock('@milkdown/crepe', () => ({
  CrepeFeature: {
    ImageBlock: 'image',
    Latex: 'latex',
    CodeMirror: 'code',
    Toolbar: 't',
    BlockEdit: 'b',
    Placeholder: 'p',
  },
  Crepe: class {
    readonly destroy = jest.fn(async () => undefined);
    readonly setReadonly = jest.fn();
    readonly create = jest.fn(async () => undefined);
    readonly editor = {
      use: jest.fn(),
      config: (configure: (context: unknown) => void) =>
        configure({
          get: () => ({ markdownUpdated: (listen: (typeof listeners)[number]) => listeners.push(listen) }),
        }),
      action: jest.fn(),
    };

    constructor(readonly options: { defaultValue: string }) {
      created.push(this);
    }
  },
}));
jest.mock('@milkdown/kit/core', () => ({ editorViewCtx: 'view' }));
jest.mock('@milkdown/kit/prose/state', () => ({ Plugin: class {}, PluginKey: class {} }));
jest.mock('@milkdown/kit/prose/view', () => ({ Decoration: {}, DecorationSet: {} }));
jest.mock('@milkdown/kit/utils', () => ({ $prose: jest.fn() }));
jest.mock('@milkdown/plugin-listener', () => ({ listener: 'listener', listenerCtx: 'listenerCtx' }));

describe('MarkdownTokenEditorComponent', () => {
  beforeEach(() => {
    created.length = 0;
    listeners.length = 0;
  });

  async function create(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(MarkdownTokenEditorComponent);
    const set = async (values: Record<string, unknown>): Promise<void> => {
      for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);

      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    };

    await set(inputs);

    return { fixture, set };
  }

  it('reports changes and does not start again with its own text', async () => {
    const { fixture, set } = await create({ markdown: 'Hello', roles: [{ key: 'a' }] });
    const changes: string[] = [];

    fixture.componentInstance.markdownChange.subscribe((markdown) => changes.push(markdown));
    listeners[0](null, 'Hello', 'Hello');
    listeners[0](null, 'Hello you', 'Hello');
    expect(changes).toHaveLength(1);
    expect(changes[0]).toContain('Hello you');

    await set({ markdown: changes[0], roles: [{ key: 'a' }] });
    expect(created).toHaveLength(1);

    await set({ markdown: 'From outside' });
    expect(created).toHaveLength(2);
    expect(created[0].destroy).toHaveBeenCalled();
    expect(created[1].options.defaultValue).toBe('From outside');
  });

  it('cannot be edited while it is disabled', async () => {
    await create({ markdown: 'Hello', disabled: true });
    expect(created[0].setReadonly).toHaveBeenCalledWith(true);
    expect(listeners).toHaveLength(0);
  });
});
