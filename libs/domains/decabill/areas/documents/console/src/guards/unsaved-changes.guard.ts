import type { CanDeactivateFn } from '@angular/router';

import type { DocumentUnsavedChanges } from '../types/unsaved-changes.types';

/** Asks before leaving a page with unsaved edits. */
export const documentUnsavedChangesGuard: CanDeactivateFn<DocumentUnsavedChanges> = (component) =>
  component?.canDeactivate ? component.canDeactivate() : true;
