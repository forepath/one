import type { ComposeCheck } from './compose-files.types';

export interface OwnedStackFile {
  composeYaml: string;
  /** Contents of the configs; the file refers to them as `./c0`, `./c1`, ... */
  configs: Array<{ name: string; content: string }>;
  /** Services (as Docker names them) that must not gain privileges. */
  noNewPrivileges: string[];
  /** Networks that exist outside of the stack. */
  networks: string[];
}

export interface OwnedStackOptions extends Pick<OwnedStackFile, 'noNewPrivileges' | 'networks'> {
  configs: string[];
  /** Add-on the stack belongs to; its networks carry it as well. */
  owner?: { module: string; ref: string } | null;
  /** Packet size of the overlay networks. */
  mtu: number | null;
}

/** Service of a stack and the volumes with local data it has in the new file. */
export interface StackServiceVolumes {
  service: string;
  volumeIds: string[];
}

/** How a stack another add-on owns differs from one of a customer (see `ownedStackDeployScript`). */
export interface OwnedStackDeploy {
  /** Number of configs that follow the stack file on stdin. */
  files: number;
  /** After the stack file was found valid, before anything changes. */
  prepare: string[];
  /** Lines that run the given `docker stack deploy`. */
  deploy: (command: string) => string[];
}

/**
 * `input`: what is sent to `docker stack deploy`. `blocked`: something has to happen first, looked at again with every
 * pass (`stopping`: soon, because containers are just stopping). `error`: the stack has to be changed.
 */
export type StackPreparation =
  | { input: string; services: StackServiceVolumes[]; owned?: OwnedStackOptions }
  | { blocked: string; stopping?: boolean }
  | { error: string };

export interface CheckedFiles {
  files: { composeYaml: string; envFile: string | null };
  check: ComposeCheck;
}
