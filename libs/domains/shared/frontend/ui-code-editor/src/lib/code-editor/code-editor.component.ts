import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  NgZone,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { MonacoLoaderService } from '@forepath/shared/frontend/util-monaco';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import type { editor } from 'monaco-editor';
import { MonacoEditorModule } from 'ngx-monaco-editor-v2';

/** A line to bring into view. Another `nonce` shows the same line again. */
export interface FpcRevealLine {
  /** Starts with 1. */
  line: number;
  nonce: number;
}

const SUGGESTIONS_ON = {
  quickSuggestions: true,
  suggestOnTriggerCharacters: true,
  acceptSuggestionOnEnter: 'on',
  tabCompletion: 'on',
  wordBasedSuggestions: 'matchingDocuments',
  suggestSelection: 'first',
  snippetSuggestions: 'top',
} as const;

/**
 * Editor for code and configuration files with line numbers, highlighting and undo. It follows the light and dark theme.
 * The editor itself is fetched when the first one is shown. The page needs `provideMonacoEditor()` in its route.
 *
 * Slot: `[fpcCodeEditorActions]` = buttons on the right of the toolbar.
 */
@Component({
  selector: 'fpc-code-editor',
  standalone: true,
  imports: [FpcButtonComponent, FpcButtonGroupComponent, FpcEmptyStateComponent, MonacoEditorModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  exportAs: 'fpcCodeEditor',
  host: { class: 'fpc-code-editor', '[class.fpc-code-editor--framed]': 'framed()', '[style.height]': 'height()' },
  templateUrl: './code-editor.component.html',
  styleUrl: './code-editor.component.scss',
})
export class FpcCodeEditorComponent {
  private readonly zone = inject(NgZone);
  private readonly theme = inject(ThemeService);
  protected readonly loader = inject(MonacoLoaderService);

  readonly value = input('');
  readonly language = input('plaintext');
  /** Names the text, such as the path of a file. A new name starts without the undo steps of the text before. */
  readonly documentId = input<string | null>(null);
  readonly readOnly = input(false, { transform: booleanAttribute });
  readonly suggestions = input(false, { transform: booleanAttribute });
  readonly tabSize = input(4);
  /** Any CSS height. Without it the editor fills its flex parent. */
  readonly height = input<string | null>(null);
  readonly framed = input(false, { transform: booleanAttribute });
  readonly toolbar = input(true, { transform: booleanAttribute });
  readonly revealLine = input<FpcRevealLine | null>(null);
  readonly undoLabel = input('Undo (Ctrl+Z)');
  readonly redoLabel = input('Redo (Ctrl+Y)');
  readonly loadingLabel = input('Loading editor...');
  readonly loadFailedLabel = input('The editor could not be loaded.');
  readonly retryLabel = input('Try again');

  /** What a person has typed. Texts set from outside are not reported. */
  readonly valueChange = output<string>();

  private readonly instance = signal<editor.IStandaloneCodeEditor | null>(null);
  private contentListener: { dispose: () => void } | null = null;
  private isApplying = false;
  private shownDocument: string | null | undefined;

  private readonly themeName = computed(() => (this.theme.isDarkMode() ? 'vs-dark' : 'vs'));
  protected readonly options = computed(() => ({
    theme: this.themeName(),
    language: this.language(),
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    fontSize: 14,
    lineNumbers: 'on' as const,
    wordWrap: 'on' as const,
    readOnly: this.readOnly(),
    tabSize: this.tabSize(),
    ...(this.suggestions() ? SUGGESTIONS_ON : { quickSuggestions: false }),
  }));

  constructor() {
    this.loader.load();

    effect(() => {
      if (this.instance()) this.loader.monaco()?.editor.setTheme(this.themeName());
    });

    effect(() => {
      const model = this.instance()?.getModel();

      if (model) this.loader.monaco()?.editor.setModelLanguage(model, this.language());
    });

    effect(() => {
      const instance = this.instance();
      const value = this.value();
      const documentId = this.documentId();

      if (instance) untracked(() => this.show(instance, value, documentId));
    });

    effect(() => {
      const instance = this.instance();
      const request = this.revealLine();

      // The line may only exist once the text has arrived.
      this.value();

      if (instance && request && request.line >= 1) queueMicrotask(() => this.reveal(instance, request.line));
    });

    inject(DestroyRef).onDestroy(() => this.release());
  }

  undo(): void {
    this.trigger('undo');
  }

  redo(): void {
    this.trigger('redo');
  }

  protected onInit(created: unknown): void {
    const instance = created as editor.IStandaloneCodeEditor | null;

    if (typeof instance?.getValue !== 'function') return;

    // The editor is created again when its options change, and then starts empty.
    this.contentListener?.dispose();
    this.shownDocument = undefined;
    this.show(instance, this.value(), this.documentId());
    this.contentListener = instance.onDidChangeModelContent(() => {
      if (this.isApplying || this.readOnly()) return;

      this.zone.run(() => this.valueChange.emit(instance.getValue()));
    });
    this.instance.set(instance);
    requestAnimationFrame(() => instance.layout());
  }

  private show(instance: editor.IStandaloneCodeEditor, value: string, documentId: string | null): void {
    const isSameDocument = this.shownDocument === documentId;

    this.shownDocument = documentId;

    if (isSameDocument && instance.getValue() === value) return;

    const position = instance.getPosition();
    const model = instance.getModel();

    this.isApplying = true;

    try {
      if (isSameDocument && model && !this.readOnly()) {
        // As an edit, so that the person can still undo the steps before it.
        instance.executeEdits('outside', [{ range: model.getFullModelRange(), text: value, forceMoveMarkers: false }]);
      } else {
        instance.setValue(value);
      }

      if (isSameDocument && position) instance.setPosition(position);
    } finally {
      this.isApplying = false;
    }
  }

  private reveal(instance: editor.IStandaloneCodeEditor, line: number): void {
    const target = Math.min(line, instance.getModel()?.getLineCount() ?? line);

    instance.revealLineInCenter(target);
    instance.setPosition({ lineNumber: target, column: 1 });
    instance.focus();
  }

  private trigger(action: 'undo' | 'redo'): void {
    if (!this.readOnly()) this.instance()?.trigger('keyboard', action, null);
  }

  private release(): void {
    this.contentListener?.dispose();

    try {
      this.instance()?.dispose();
    } catch {
      // The editor has already been removed with its element.
    }
  }
}
