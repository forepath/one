/** Overview error code when the host has no usable tooling (the console offers "Install"). */
export const INTERCONNECT_TOOLING_MISSING_CODE = 'INTERCONNECT_TOOLING_MISSING';
/** The required Network Manager is not ready yet (member status `waiting`). */
export const INTERCONNECT_WAITING_FOR_NETWORK_MANAGER_CODE = 'INTERCONNECT_WAITING_FOR_NETWORK_MANAGER';
/** EL10 RHEL-84185: the kernel / userspace cannot create WireGuard links. */
export const INTERCONNECT_WIREGUARD_UNAVAILABLE_CODE = 'INTERCONNECT_WIREGUARD_UNAVAILABLE';
export const INTERCONNECT_LIMIT_REACHED_CODE = 'INTERCONNECT_LIMIT_REACHED';
export const INTERCONNECT_ADDRESS_CONFLICT_CODE = 'INTERCONNECT_ADDRESS_CONFLICT';
export const INTERCONNECT_POOL_EXHAUSTED_CODE = 'INTERCONNECT_POOL_EXHAUSTED';
/** The network or member is used by another add-on (e.g. a Docker swarm). */
export const INTERCONNECT_IN_USE_CODE = 'INTERCONNECT_IN_USE';
export const INTERCONNECT_HUB_REQUIRED_CODE = 'INTERCONNECT_HUB_REQUIRED';
export const INTERCONNECT_READ_ONLY_CODE = 'INTERCONNECT_READ_ONLY';
export const INTERCONNECT_PEERING_DISABLED_CODE = 'INTERCONNECT_PEERING_DISABLED';
export const INTERCONNECT_PEERING_INVALID_CODE = 'INTERCONNECT_PEERING_INVALID';
/** The accepting side of a peering cannot change the peering link (the inviting side manages it). */
export const INTERCONNECT_PEERING_LINK_READ_ONLY_CODE = 'INTERCONNECT_PEERING_LINK_READ_ONLY';
/** No prefix proposal of the other side is open (confirm / reject). */
export const INTERCONNECT_PEERING_NO_PROPOSAL_CODE = 'INTERCONNECT_PEERING_NO_PROPOSAL';
export const INTERCONNECT_DYNAMIC_ROUTING_DISABLED_CODE = 'INTERCONNECT_DYNAMIC_ROUTING_DISABLED';
/** A server can be in only one network with dynamic routing (one FRR configuration per host). */
export const INTERCONNECT_DYNAMIC_NETWORK_CONFLICT_CODE = 'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT';
/** Dynamic mode refused: the host has an frr.conf that Decabill did not write. */
export const INTERCONNECT_FOREIGN_FRR_CONFIG_CODE = 'INTERCONNECT_FOREIGN_FRR_CONFIG';
/** 400: a pinned underlay endpoint is not an address of that server end (or the end is an external device). */
export const INTERCONNECT_ENDPOINT_INVALID_CODE = 'INTERCONNECT_ENDPOINT_INVALID';
/** 409: the pinned underlay endpoints cannot reach each other (family mismatch, no address in the same network). */
export const INTERCONNECT_ENDPOINT_UNREACHABLE_CODE = 'INTERCONNECT_ENDPOINT_UNREACHABLE';
