/** A page that may hold unsaved edits (template, building block and document editors). */
export interface DocumentUnsavedChanges {
  /** True to leave; a page with unsaved edits asks first. */
  canDeactivate(): boolean | Promise<boolean>;
}
