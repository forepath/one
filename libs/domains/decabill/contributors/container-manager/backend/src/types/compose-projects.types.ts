import type { ContainerProjectOwner } from '@decabill/container-manager-api';
import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';

export interface ComposeLocation {
  name: string;
  directory: string;
  /** Compose files of the project (several when it was started with more than one `-f`). */
  configFiles: string[];
}

export interface ComposeDeployOptions {
  /** `docker compose pull` before starting. */
  pull?: boolean;
  /** `--renew-anon-volumes`: recreate anonymous volumes instead of reusing their data. */
  renewVolumes?: boolean;
  /** `--force-recreate`: recreate containers even when nothing changed (redeploy). */
  forceRecreate?: boolean;
}

/** Who may change a project on the server: nobody but this add-on for this purpose, or (without a module) the customer. */
export interface ComposeGuard {
  owner?: ContainerProjectOwner;
  /** Former owners that do not exist any more: a project of theirs may be changed as well. */
  leftOver?: readonly ContainerProjectOwner[];
}

/** Host target of an owned deployment (resolved by the module API; the calling add-on authorizes its users). */
export interface ComposeHostTarget {
  subscriptionId: string;
  itemId: string;
  item: ServiceRecord;
  ownerUserId: string;
}
