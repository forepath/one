import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  NgZone,
  OnDestroy,
  output,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { MonacoLoaderService } from '@forepath/shared/frontend/util-monaco';
import type { editor } from 'monaco-editor';
import { MonacoEditorModule } from 'ngx-monaco-editor-v2';

import { ThemeService } from '../theme.service';

import { applyDecabillMonacoEditorTheme } from './monaco-decabill-theme';

@Component({
  selector: 'framework-monaco-editor-wrapper',
  standalone: true,
  imports: [CommonModule, MonacoEditorModule, FpcButtonComponent, FpcButtonGroupComponent, FpcEmptyStateComponent],
  templateUrl: './monaco-editor-wrapper.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './monaco-editor-wrapper.component.scss',
})
export class MonacoEditorWrapperComponent implements OnDestroy {
  private readonly ngZone = inject(NgZone);
  private readonly themeService = inject(ThemeService);
  protected readonly monacoLoader = inject(MonacoLoaderService);

  value = input<string>('');
  language = input<string>('plaintext');
  readOnly = input<boolean>(false);
  editorHeight = input<string>('20rem');

  valueChange = output<string>();

  private readonly editorInstance = signal<editor.IStandaloneCodeEditor | null>(null);
  private contentChangeDisposable: { dispose: () => void } | null = null;
  private isApplyingExternalValue = false;

  readonly editorOptions = computed(() => ({
    theme: this.themeService.isDarkMode() ? 'decabill-vs-dark' : 'decabill-vs',
    language: this.language(),
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    fontSize: 14,
    lineNumbers: 'on' as const,
    wordWrap: 'on' as const,
    readOnly: this.readOnly(),
    quickSuggestions: false,
    tabSize: 2,
  }));

  constructor() {
    this.monacoLoader.load();

    // Also defines the themes before the first editor is created with one of them.
    effect(() => {
      const monaco = this.monacoLoader.monaco();
      const isDarkMode = this.themeService.isDarkMode();

      if (monaco) {
        applyDecabillMonacoEditorTheme(monaco, isDarkMode);
      }
    });

    effect(() => {
      const externalValue = this.value();
      const editorInstance = this.editorInstance();

      if (!editorInstance || this.isApplyingExternalValue) {
        return;
      }

      const currentValue = editorInstance.getValue();

      if (currentValue === externalValue) {
        return;
      }

      this.isApplyingExternalValue = true;
      const position = editorInstance.getPosition();

      editorInstance.setValue(externalValue);

      if (position) {
        editorInstance.setPosition(position);
      }

      this.isApplyingExternalValue = false;
    });

    effect(() => {
      const language = this.language();
      const editorInstance = this.editorInstance();
      const model = editorInstance?.getModel();

      if (model) {
        this.monacoLoader.monaco()?.editor.setModelLanguage(model, language);
      }
    });
  }

  ngOnDestroy(): void {
    this.contentChangeDisposable?.dispose();

    const editorInstance = this.editorInstance();

    if (editorInstance) {
      try {
        editorInstance.dispose();
      } catch {
        // Ignore disposal errors during teardown.
      }
    }
  }

  onEditorInit(event: editor.IStandaloneCodeEditor | unknown): void {
    const editorInstance = event as editor.IStandaloneCodeEditor;

    if (!editorInstance || typeof editorInstance.getValue !== 'function') {
      return;
    }

    this.editorInstance.set(editorInstance);

    const model = editorInstance.getModel();

    if (model) {
      this.monacoLoader.monaco()?.editor.setModelLanguage(model, this.language());
    }

    this.isApplyingExternalValue = true;
    editorInstance.setValue(this.value());
    this.isApplyingExternalValue = false;

    this.contentChangeDisposable?.dispose();
    this.contentChangeDisposable = editorInstance.onDidChangeModelContent(() => {
      if (this.isApplyingExternalValue || this.readOnly()) {
        return;
      }

      const currentEditor = this.editorInstance();

      if (!currentEditor) {
        return;
      }

      this.ngZone.run(() => {
        this.valueChange.emit(currentEditor.getValue());
      });
    });

    requestAnimationFrame(() => {
      editorInstance.layout();
    });
  }

  undo(): void {
    const editorInstance = this.editorInstance();

    if (!editorInstance || this.readOnly()) {
      return;
    }

    editorInstance.trigger('keyboard', 'undo', null);
  }

  redo(): void {
    const editorInstance = this.editorInstance();

    if (!editorInstance || this.readOnly()) {
      return;
    }

    editorInstance.trigger('keyboard', 'redo', null);
  }
}
