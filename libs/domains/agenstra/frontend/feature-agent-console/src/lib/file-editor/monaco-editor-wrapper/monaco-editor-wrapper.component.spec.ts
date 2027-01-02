import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { type MonacoApi, MonacoLoaderService, type MonacoLoadState } from '@forepath/shared/frontend/util-monaco';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { MonacoEditorModule } from 'ngx-monaco-editor-v2';

import { MonacoEditorWrapperComponent } from './monaco-editor-wrapper.component';

describe('MonacoEditorWrapperComponent', () => {
  const state = signal<MonacoLoadState>('loading');
  const api = { editor: { setModelLanguage: jest.fn(), setTheme: jest.fn() } };
  const load = jest.fn();
  let fixture: ComponentFixture<MonacoEditorWrapperComponent>;
  const element = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    jest.clearAllMocks();
    state.set('loading');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MonacoLoaderService,
          useValue: { state, monaco: signal(api as unknown as MonacoApi), load },
        },
        { provide: ThemeService, useValue: { isDarkMode: signal(true) } },
      ],
    });
    TestBed.overrideComponent(MonacoEditorWrapperComponent, {
      remove: { imports: [MonacoEditorModule] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(MonacoEditorWrapperComponent);
    fixture.componentRef.setInput('filePath', 'notes.ts');
    fixture.componentRef.setInput('fileType', 'text');
    fixture.componentRef.setInput('text', 'let a = 1;');
    fixture.detectChanges();
  });

  it('shows a placeholder until the editor has arrived', () => {
    expect(load).toHaveBeenCalled();
    expect(element().querySelector('ngx-monaco-editor')).toBeNull();
    expect(element().querySelector('fpc-empty-state')?.getAttribute('aria-busy')).toBe('true');
  });

  it('offers another attempt when the editor could not be loaded', () => {
    state.set('failed');
    fixture.detectChanges();
    load.mockClear();

    expect(element().textContent).toContain('The editor could not be loaded.');
    element().querySelector<HTMLButtonElement>('fpc-empty-state button')?.click();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('sets text, language and theme in the editor that has arrived', () => {
    let content = '';
    const model = {};
    const instance = {
      getValue: () => content,
      setValue: (value: string) => (content = value),
      getModel: () => model,
      getPosition: () => null,
      setPosition: jest.fn(),
      onDidChangeModelContent: () => ({ dispose: jest.fn() }),
      onDidBlurEditorWidget: () => ({ dispose: jest.fn() }),
      layout: jest.fn(),
      dispose: jest.fn(),
    };

    state.set('ready');
    fixture.detectChanges();
    fixture.debugElement.query(By.css('ngx-monaco-editor')).triggerEventHandler('onInit', instance);
    fixture.detectChanges();

    expect(content).toBe('let a = 1;');
    expect(api.editor.setModelLanguage).toHaveBeenCalledWith(model, 'typescript');
    expect(api.editor.setTheme).toHaveBeenCalledWith('vs-dark');
  });
});
