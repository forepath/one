import type {
  CreateNetworkPresetInput,
  NetworkIpsMode,
  NetworkIpsSettingsInput,
  NetworkPresetState,
  UpdateNetworkPresetInput,
} from './network-presets.types';

/** One write to the IDS / IPS of a service. */
export type NetworkIpsChange =
  | { type: 'enable'; mode: NetworkIpsMode }
  | { type: 'disable' }
  | { type: 'saveSettings'; settings: NetworkIpsSettingsInput }
  | { type: 'block'; address: string }
  | { type: 'unblock'; address: string };

/** A change that went through. Settings may still wait for the server to confirm them. */
export interface NetworkIpsOutcome {
  type: NetworkIpsChange['type'];
  isConfirmed: boolean;
}

/** One write to the presets of a service. */
export type NetworkServicePresetChange =
  | { type: 'attach'; presetId: string }
  | { type: 'saveOverrides'; assignmentId: string; overrides: Record<string, boolean> }
  | { type: 'update'; assignmentId: string }
  | { type: 'detach'; assignmentId: string };

export interface NetworkServicePresetOutcome {
  type: NetworkServicePresetChange['type'];
  /** State of the preset on the server afterwards; null once it is detached. */
  state: NetworkPresetState | null;
  error: string | null;
}

/** One write on the page of the presets. */
export type NetworkPresetChange =
  | { type: 'create'; input: CreateNetworkPresetInput }
  | { type: 'update'; presetId: string; input: UpdateNetworkPresetInput }
  | { type: 'delete'; presetId: string }
  | { type: 'resume'; presetId: string };

export interface NetworkPresetFailure {
  type: NetworkPresetChange['type'];
  error: string;
}

/** What happened in the dialog with the services of a preset. */
export type NetworkPresetServicesOutcome =
  | { type: 'assigned'; assigned: number; skipped: number }
  | { type: 'resumed' };
