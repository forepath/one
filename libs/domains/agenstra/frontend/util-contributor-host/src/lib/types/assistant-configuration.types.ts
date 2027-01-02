import type { InputSignal, OutputEmitterRef, Type } from '@angular/core';

/** Dialog with the configuration of a workspace or an environment. It opens when it is created. */
export interface AssistantConfigurationDialog {
  clientId: InputSignal<string>;
  /** The environment, or `null` for the whole workspace. */
  agentId: InputSignal<string | null>;
  closed: OutputEmitterRef<void>;
  /** Asks for a file of the environment in the editor of the console. */
  fileOpened: OutputEmitterRef<string>;
}

/** What the console needs to know about the configuration of an assistant. */
export interface AssistantConfigurationUi {
  /** Loaded when somebody opens the configuration. */
  readonly loadDialog: () => Promise<Type<AssistantConfigurationDialog>>;
  /** Page with the configuration for all workspaces, by its id. */
  readonly pageId: string;
  /** Message of the chat connection which says that a new configuration is in use. */
  readonly appliedEvent: string;
}
