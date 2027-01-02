import { CUSTOM_ELEMENTS_SCHEMA, type DebugElement, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type MonacoApi, MonacoLoaderService, type MonacoLoadState } from '@forepath/shared/frontend/util-monaco';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { MonacoEditorModule } from 'ngx-monaco-editor-v2';

import { FpcCodeEditorComponent } from './code-editor.component';

/** Behaves like the editor: changes are reported at once, also those made by the program. */
function createInstance() {
  let text = '';
  let listener: (() => void) | null = null;
  const write = (value: string): void => {
    text = value;
    listener?.();
  };
  const model = { getFullModelRange: () => 'all', getLineCount: () => 3 };

  return {
    write,
    getValue: () => text,
    setValue: jest.fn(write),
    executeEdits: jest.fn((_source: string, edits: { text: string }[]) => write(edits[0].text)),
    getModel: () => model,
    getPosition: () => ({ lineNumber: 1, column: 2 }),
    setPosition: jest.fn(),
    revealLineInCenter: jest.fn(),
    focus: jest.fn(),
    trigger: jest.fn(),
    layout: jest.fn(),
    dispose: jest.fn(),
    onDidChangeModelContent: (callback: () => void) => {
      listener = callback;

      return { dispose: () => (listener = null) };
    },
  };
}

describe('FpcCodeEditorComponent', () => {
  const isDarkMode = signal(false);
  const monaco = { editor: { setModelLanguage: jest.fn(), setTheme: jest.fn() } };
  const state = signal<MonacoLoadState>('ready');
  const loader = { state, monaco: signal(monaco as unknown as MonacoApi), load: jest.fn() };
  let fixture: ComponentFixture<FpcCodeEditorComponent>;
  let instance: ReturnType<typeof createInstance>;
  let typed: string[];
  const set = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  };
  const stub = (): DebugElement => fixture.debugElement.query(By.css('ngx-monaco-editor'));
  const options = (): Record<string, unknown> => stub().properties['options'];

  beforeEach(() => {
    jest.clearAllMocks();
    isDarkMode.set(false);
    state.set('ready');
    TestBed.configureTestingModule({
      providers: [
        { provide: ThemeService, useValue: { isDarkMode } },
        { provide: MonacoLoaderService, useValue: loader },
      ],
    });
    TestBed.overrideComponent(FpcCodeEditorComponent, {
      remove: { imports: [MonacoEditorModule] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(FpcCodeEditorComponent);
    typed = [];
    fixture.componentInstance.valueChange.subscribe((value) => typed.push(value));
    set({ value: 'a: 1', language: 'yaml', documentId: 'a.yaml' });
    instance = createInstance();
    stub().triggerEventHandler('onInit', instance);
    fixture.detectChanges();
  });

  it('shows the text and reports only what is typed', () => {
    expect(instance.getValue()).toBe('a: 1');
    expect(typed).toEqual([]);

    instance.write('a: 2');
    expect(typed).toEqual(['a: 2']);
  });

  it('keeps the undo steps when the same text changes from outside', () => {
    instance.setValue.mockClear();
    set({ value: 'a: 3' });

    expect(instance.executeEdits).toHaveBeenCalledTimes(1);
    expect(instance.setValue).not.toHaveBeenCalled();
    expect(instance.setPosition).toHaveBeenCalledWith({ lineNumber: 1, column: 2 });
    expect(typed).toEqual([]);
  });

  it('starts anew with another document, also when its text is the same', () => {
    instance.setValue.mockClear();
    set({ documentId: 'b.yaml' });

    expect(instance.setValue).toHaveBeenCalledWith('a: 1');
    expect(instance.executeEdits).not.toHaveBeenCalled();
  });

  it('can only be read when told so', () => {
    set({ readOnly: true, value: 'b: 1' });
    fixture.componentInstance.undo();

    expect(instance.getValue()).toBe('b: 1');
    expect(instance.executeEdits).not.toHaveBeenCalled();
    expect(instance.trigger).not.toHaveBeenCalled();
    expect(options()['readOnly']).toBe(true);
    expect(typed).toEqual([]);
  });

  it('undoes and redoes from the toolbar', () => {
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');

    buttons[0].click();
    buttons[1].click();
    expect(instance.trigger.mock.calls.map((call) => call[1])).toEqual(['undo', 'redo']);

    set({ toolbar: false });
    expect((fixture.nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });

  it('follows language and theme', () => {
    expect(monaco.editor.setModelLanguage).toHaveBeenLastCalledWith(instance.getModel(), 'yaml');
    expect(monaco.editor.setTheme).toHaveBeenLastCalledWith('vs');

    isDarkMode.set(true);
    set({ language: 'shell' });
    expect(monaco.editor.setModelLanguage).toHaveBeenLastCalledWith(instance.getModel(), 'shell');
    expect(monaco.editor.setTheme).toHaveBeenLastCalledWith('vs-dark');
  });

  it('brings a line into view, at most the last one', async () => {
    set({ revealLine: { line: 40, nonce: 1 } });
    await Promise.resolve();

    expect(instance.revealLineInCenter).toHaveBeenCalledWith(3);
    expect(instance.focus).toHaveBeenCalled();
  });

  it('completes words only when wanted', () => {
    expect(options()['quickSuggestions']).toBe(false);
    set({ suggestions: true });
    expect(options()).toMatchObject({ quickSuggestions: true, tabCompletion: 'on' });
  });

  it('shows the text again in an editor that was created anew', () => {
    const next = createInstance();

    stub().triggerEventHandler('onInit', next);
    fixture.detectChanges();
    expect(next.getValue()).toBe('a: 1');

    instance.write('old');
    expect(typed).toEqual([]);
  });

  it('asks for the editor when shown and keeps its place until it has arrived', () => {
    expect(loader.load).toHaveBeenCalledTimes(1);

    state.set('loading');
    set({ loadingLabel: 'Moment' });
    const place = (fixture.nativeElement as HTMLElement).querySelector('fpc-empty-state');

    expect(stub()).toBeNull();
    expect(place?.getAttribute('aria-busy')).toBe('true');
    expect(place?.textContent).toContain('Moment');
  });

  it('offers another attempt when the editor could not be loaded', () => {
    state.set('failed');
    set({ loadFailedLabel: 'Failed', retryLabel: 'Again' });
    const place = (fixture.nativeElement as HTMLElement).querySelector('fpc-empty-state');

    expect(place?.textContent).toContain('Failed');
    place?.querySelector('button')?.click();
    expect(loader.load).toHaveBeenCalledTimes(2);
  });

  it('removes the editor with the component', () => {
    fixture.destroy();
    expect(instance.dispose).toHaveBeenCalled();
  });
});
