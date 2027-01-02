import { type SwarmAffectedVolume } from './container-swarm-volumes.types';

/** The API refused a change because services with local data stop with it. */
export interface LocalDataQuestion {
  volumes: SwarmAffectedVolume[];
  /** The list is not the one that was confirmed before. */
  changed: boolean;
  confirm: () => void;
}
