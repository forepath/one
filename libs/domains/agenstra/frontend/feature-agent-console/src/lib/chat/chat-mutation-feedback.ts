import { DestroyRef } from '@angular/core';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Observable } from 'rxjs';

import { watchMutationFeedback } from '../shared/mutation-feedback';

/** Pending flag and failure of one mutation of the chat page. */
export interface ChatMutationStreams {
  loading$: Observable<boolean>;
  error$: Observable<string | null | undefined>;
}

/**
 * Toasts of the workspace / environment / chat session mutations of the chat page. The delete, rename and edit
 * dialogs show no inline error, so their failures are toasts (the dialog stays open for a retry); the create
 * environment and autonomy dialogs show their failure inline while they are open.
 */
export function registerChatMutationFeedback(options: {
  notify: NotifyService;
  destroyRef: DestroyRef;
  createWorkspace: ChatMutationStreams;
  updateWorkspace: ChatMutationStreams;
  deleteWorkspace: ChatMutationStreams;
  createEnvironment: ChatMutationStreams & { inline: () => boolean };
  updateEnvironment: ChatMutationStreams;
  deleteEnvironment: ChatMutationStreams;
  renameChat: ChatMutationStreams;
  deleteChat: ChatMutationStreams;
  saveAutonomy: ChatMutationStreams & { inline: () => boolean };
}): void {
  const { notify, destroyRef } = options;
  const watch = (streams: ChatMutationStreams & { inline?: () => boolean }, success: string) =>
    watchMutationFeedback({ ...streams, notify, destroyRef, success });

  watch(options.createWorkspace, $localize`:@@featureChat-workspaceCreated:Workspace created.`);
  watch(options.updateWorkspace, $localize`:@@featureChat-workspaceSaved:Workspace saved.`);
  watch(options.deleteWorkspace, $localize`:@@featureChat-workspaceDeleted:Workspace deleted.`);
  watch(options.createEnvironment, $localize`:@@featureChat-environmentCreated:Environment created.`);
  watch(options.updateEnvironment, $localize`:@@featureChat-environmentSaved:Environment saved.`);
  watch(options.deleteEnvironment, $localize`:@@featureChat-environmentDeleted:Environment deleted.`);
  watch(options.renameChat, $localize`:@@featureChat-chatSessionRenamed:Chat session renamed.`);
  watch(options.deleteChat, $localize`:@@featureChat-chatSessionDeleted:Chat session deleted.`);
  watch(options.saveAutonomy, $localize`:@@featureChat-autonomySaved:Autonomy settings saved.`);
}
