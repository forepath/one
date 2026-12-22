import type { WritableSignal } from '@angular/core';
import type { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';

/** Where the editor runs: a page (admin) or an open modal (workspace / agent config dialog). */
export type AgentConfigEditorPresentation = 'page' | 'modal';

/**
 * Failure of an editor action (save, seed from catalog): a toast on the page, inline in an open modal (the user
 * needs it next to the form while retrying). Load and validation errors are not routed through here; they stay inline.
 */
export function reportAgentConfigActionError(
  presentation: AgentConfigEditorPresentation,
  message: string,
  notify: Pick<NotifyService, 'error'>,
  inlineError: WritableSignal<string | null>,
): void {
  if (presentation === 'modal') {
    inlineError.set(message);

    return;
  }

  inlineError.set(null);
  notify.error(message);
}

/**
 * A saved configuration: a success toast on the page. In a modal the host closes the dialog on `saved` and reports
 * the outcome itself, so the editor stays silent there.
 */
export function reportAgentConfigSaved(
  presentation: AgentConfigEditorPresentation,
  message: string,
  notify: Pick<NotifyService, 'success'>,
): void {
  if (presentation === 'page') {
    notify.success(message);
  }
}
