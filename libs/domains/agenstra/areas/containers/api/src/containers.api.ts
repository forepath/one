import type { HostIsolationCapabilitiesDto, IsolationLevel } from './types/isolation.types';

/** Which isolation levels this host can run, found out by starting containers. */
export interface HostIsolationApi {
  /** Result of the last finished check. */
  getCapabilities(): HostIsolationCapabilitiesDto;
  /** For a new environment: waits for the first check, and checks again when the host could not run anything. */
  getCapabilitiesForCreation(): Promise<HostIsolationCapabilitiesDto>;
  /** Checks every level, or joins a check that runs already. */
  probe(): Promise<HostIsolationCapabilitiesDto>;
  /** The result after a check of virtual machines that still runs in the background. */
  whenMicrovmProbed(): Promise<HostIsolationCapabilitiesDto>;
  /** The container of an environment has started. */
  recordRuntimeSuccess(level: IsolationLevel): void;
  /** The container of an environment did not start. Several failures in a row lead to a new check. */
  recordRuntimeFailure(level: IsolationLevel): void;
}
