import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MonacoLoaderService, type MonacoApi, type MonacoLoadState } from '@forepath/shared/frontend/util-monaco';
import { provideMonacoEditor } from 'ngx-monaco-editor-v2';

import { ThemeService } from '../theme.service';

import { MonacoEditorWrapperComponent } from './monaco-editor-wrapper.component';

describe('MonacoEditorWrapperComponent', () => {
  const view = window as unknown as Record<string, unknown>;
  const state = signal<MonacoLoadState>('idle');
  const monaco = signal<MonacoApi | null>(null);
  const isDarkMode = signal(true);
  const load = jest.fn();
  let fixture: ComponentFixture<MonacoEditorWrapperComponent>;
  let onContentChange: () => void;
  let content: string;
  const model = {};
  const editorInstance = {
    getValue: () => content,
    setValue: jest.fn((value: string) => {
      content = value;
      onContentChange?.();
    }),
    getModel: () => model,
    getPosition: () => null,
    setPosition: jest.fn(),
    onDidChangeModelContent: jest.fn((listener: () => void) => {
      onContentChange = listener;

      return { dispose: jest.fn() };
    }),
    onDidBlurEditorWidget: () => ({ dispose: jest.fn() }),
    layout: jest.fn(),
    dispose: jest.fn(),
  };
  const api = {
    editor: {
      create: jest.fn(() => editorInstance),
      defineTheme: jest.fn(),
      setTheme: jest.fn(),
      setModelLanguage: jest.fn(),
    },
  };
  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    jest.clearAllMocks();
    content = '';
    state.set('idle');
    monaco.set(null);
    isDarkMode.set(true);
    TestBed.configureTestingModule({
      imports: [MonacoEditorWrapperComponent],
      providers: [
        provideMonacoEditor(),
        { provide: MonacoLoaderService, useValue: { state, monaco, load } },
        { provide: ThemeService, useValue: { isDarkMode } },
      ],
    });
    fixture = TestBed.createComponent(MonacoEditorWrapperComponent);
    fixture.componentRef.setInput('value', 'services: {}');
    fixture.componentRef.setInput('language', 'yaml');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    delete view['monaco'];
  });

  it('asks for the editor when displayed and shows a placeholder until it is there', () => {
    expect(load).toHaveBeenCalledTimes(1);
    expect(element().querySelector('ngx-monaco-editor')).toBeNull();
    expect(element().querySelector('fpc-empty-state')?.getAttribute('aria-busy')).toBe('true');
  });

  it('offers another attempt when the editor could not be loaded', () => {
    state.set('failed');
    fixture.detectChanges();

    expect(element().textContent).toContain('The editor could not be loaded.');

    element().querySelector<HTMLButtonElement>('fpc-empty-state button')?.click();

    expect(load).toHaveBeenCalledTimes(2);
  });

  it('applies value, language and theme to the loaded instance', () => {
    const changes: string[] = [];

    fixture.componentInstance.valueChange.subscribe((value) => changes.push(value));
    view['monaco'] = api;
    monaco.set(api as unknown as MonacoApi);
    state.set('ready');
    fixture.detectChanges();

    expect(api.editor.defineTheme.mock.invocationCallOrder[0]).toBeLessThan(
      api.editor.create.mock.invocationCallOrder[0],
    );
    expect(api.editor.setTheme).toHaveBeenCalledWith('decabill-vs-dark');
    expect(api.editor.setModelLanguage).toHaveBeenCalledWith(model, 'yaml');
    expect(content).toBe('services: {}');
    expect(changes).toEqual([]);

    content = 'services: { web: {} }';
    onContentChange();

    expect(changes).toEqual(['services: { web: {} }']);

    isDarkMode.set(false);
    fixture.detectChanges();

    expect(api.editor.setTheme).toHaveBeenLastCalledWith('decabill-vs');
  });
});
