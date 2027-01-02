import type { HostIsolationCapabilitiesDto } from '@agenstra/containers-api';

/** One completed check of a computer, as it is stored. */
export interface IsolationObservation {
  readonly revision: string;
  readonly standardState: string;
  readonly sandboxedState: string;
  /** `null` when the agent manager does not know the level yet. */
  readonly sandboxedKvmState: string | null;
  readonly microvmState: string | null;
  readonly recommendedLevel: string | null;
  readonly capabilities: HostIsolationCapabilitiesDto;
  readonly probedAt: Date;
}
