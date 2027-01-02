import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { VcsFacade } from '@forepath/agenstra/frontend/data-access-agent-console';
import { type MonacoApi, MonacoLoaderService, type MonacoLoadState } from '@forepath/shared/frontend/util-monaco';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { BehaviorSubject } from 'rxjs';

import { GitDiffViewerComponent } from './git-diff-viewer.component';

const side = () => ({ deltaDecorations: jest.fn(() => []), dispose: jest.fn() });

describe('GitDiffViewerComponent', () => {
  const state = signal<MonacoLoadState>('loading');
  const monaco = signal<MonacoApi | null>(null);
  const isDarkMode = signal(false);
  const load = jest.fn();
  const [original, modified] = [side(), side()];
  const diffEditor = {
    getOriginalEditor: () => original,
    getModifiedEditor: () => modified,
    getModel: () => null,
    setModel: jest.fn(),
    layout: jest.fn(),
    dispose: jest.fn(),
  };
  const api = {
    editor: { createDiffEditor: jest.fn(() => diffEditor), createModel: jest.fn(() => ({})), setTheme: jest.fn() },
  };
  let fixture: ComponentFixture<GitDiffViewerComponent>;
  const element = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    // jsdom knows no sizes; the component waits for some before it creates the editor.
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(800);
    jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    state.set('loading');
    monaco.set(null);
    isDarkMode.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: MonacoLoaderService, useValue: { state, monaco, load } },
        { provide: ThemeService, useValue: { isDarkMode } },
        {
          provide: VcsFacade,
          useValue: {
            diff$: new BehaviorSubject(null),
            loadingDiff$: new BehaviorSubject(false),
            loadDiff: jest.fn(),
            clearDiff: jest.fn(),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(GitDiffViewerComponent);
    fixture.componentRef.setInput('clientId', 'c');
    fixture.componentRef.setInput('agentId', 'a');
    fixture.componentRef.setInput('filePath', 'a.ts');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('waits for the editor without creating one', () => {
    jest.runOnlyPendingTimers();

    expect(load).toHaveBeenCalledTimes(1);
    expect(element().querySelector('fpc-spinner')).not.toBeNull();
    expect(element().querySelector('.diff-editor-container')).toBeNull();
    expect(api.editor.createDiffEditor).not.toHaveBeenCalled();
  });

  it('offers another attempt when the editor could not be loaded', () => {
    state.set('failed');
    fixture.detectChanges();

    expect(element().textContent).toContain('The editor could not be loaded.');
    element().querySelector<HTMLButtonElement>('fpc-empty-state button')?.click();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('creates the editor once it has arrived and follows the theme', () => {
    monaco.set(api as unknown as MonacoApi);
    state.set('ready');
    fixture.detectChanges();
    jest.runOnlyPendingTimers();
    fixture.detectChanges();

    expect(api.editor.createDiffEditor).toHaveBeenCalledTimes(1);

    isDarkMode.set(true);
    fixture.detectChanges();
    expect(api.editor.setTheme).toHaveBeenLastCalledWith('vs-dark');
  });
});
