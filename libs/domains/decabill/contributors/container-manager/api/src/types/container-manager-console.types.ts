import type { SwarmStackVolume, SwarmStackVolumeChoice } from './swarm-stacks.types';

/** Files with which an editor of the console starts. */
export interface ComposeDraftFiles {
  name: string;
  composeYaml: string;
  env: string;
  /** Template the draft was rendered from, for example `application-store:<app>@<version>`. */
  origin?: string;
  /** Shown above the editor, for example DNS records that have to be added by hand. */
  notes?: string[];
}

/** For a new compose project on the server of a service. */
export interface ComposeDraft extends ComposeDraftFiles {
  subscriptionId: string;
  itemId: string;
}

/** For a new stack in a swarm. */
export interface StackDraft extends ComposeDraftFiles {
  swarmId: string;
}

export interface SwarmServerName {
  itemId: string;
  name: string;
}

/** What other add-ons may use in the console. Drafts stay in memory for a few minutes, because they hold secrets. */
export interface ContainerManagerConsole {
  /** The Containers tab of the service opens its editor with the draft, once. */
  offerProject(draft: ComposeDraft): void;
  /** The same for the stacks of the swarm. */
  offerStack(draft: StackDraft): void;
  listServerNames(swarmId: string, asAdmin: boolean): Promise<SwarmServerName[]>;
  /** Words for an error of the API about a swarm. `null` for others. */
  describeError(error: unknown): string | null;
}

/** What `SWARM_VOLUMES_DIALOG` asks. */
export interface SwarmVolumesQuestion {
  /** All volumes of the stack. Only those that need an answer are shown. */
  volumes: readonly SwarmStackVolume[];
  /** Servers without a name here cannot be chosen. */
  servers: readonly SwarmServerName[];
  saveLabel: string;
  isSaving: boolean;
  error: string | null;
  confirm: (choices: SwarmStackVolumeChoice[]) => void;
  close: () => void;
}
