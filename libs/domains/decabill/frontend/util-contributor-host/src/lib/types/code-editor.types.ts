import type { InputSignal, OutputEmitterRef, Type } from '@angular/core';

/** The code editor of the console, as far as contributors may use it. */
export interface CodeEditor {
  readonly value: InputSignal<string>;
  /** Language for colours and checks, for example `yaml`. */
  readonly language: InputSignal<string>;
  readonly readOnly: InputSignal<boolean>;
  /** CSS height, for example `20rem`. */
  readonly editorHeight: InputSignal<string>;
  readonly valueChange: OutputEmitterRef<string>;
}

/** Loads the code editor. It is large, so only pages that need it load it. */
export type CodeEditorLoader = () => Promise<Type<CodeEditor>>;
