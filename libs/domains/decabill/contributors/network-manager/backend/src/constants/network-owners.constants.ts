import type { FindInterfaceOwner } from '../types/network-overview.types';

/** Every interface belongs to the service itself. */
export const NO_INTERFACE_OWNER: FindInterfaceOwner = () => null;
