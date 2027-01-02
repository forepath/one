import type { InputSignal, OutputEmitterRef, Type } from '@angular/core';

/** The code editor of the console, as far as contributors may use it. */
export interface CodeEditor {
  filePath: InputSignal<string | null>;
  text: InputSignal<string | null>;
  isDirty: InputSignal<boolean>;
  autosaveEnabled: InputSignal<boolean>;
  /** Shows the buttons for saving in the editor. */
  showSaveActions: InputSignal<boolean>;
  showDownload: InputSignal<boolean>;
  saving: InputSignal<boolean>;
  /** Id of the check box for saving by itself. Different for each editor on a page. */
  autosaveCheckId: InputSignal<string>;
  contentChange: OutputEmitterRef<string>;
  saveRequest: OutputEmitterRef<void>;
  autosaveEnabledChange: OutputEmitterRef<boolean>;
}

/** Loads the code editor. It is large, so only pages that need it load it. */
export type CodeEditorLoader = () => Promise<Type<CodeEditor>>;
