/** Container label marking short-lived isolation probe containers (value `1`). */
export const ISOLATION_PROBE_LABEL = 'io.agenstra.isolation-probe';
/** Docker volume / container name prefix of isolation probes. */
export const ISOLATION_PROBE_NAME_PREFIX = 'agenstra-isolation-probe-';
/** Port that the shared network is checked with. It only listens on the loopback address. */
export const PROBE_LOOPBACK_PORT = 18765;
/** Error of runsc when the KVM platform cannot open its device. */
export const KVM_DEVICE_ERROR_PATTERN = /error opening KVM device file|\/dev\/kvm/i;
