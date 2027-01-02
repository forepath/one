import type {
  ComposeCheck,
  ComposeCheckInput,
  ComposeInspection,
  ComposeLimitsInput,
} from '../types/compose-files.types';
import type { ComposeStorage, ComposeStoragePlan, ComposeVariables } from '../types/compose-storage.types';
import type { OwnedStackFile } from '../types/swarm-stacks.types';
import { stackHints } from '../utils/compose/compose-hints.utils';
import { moduleNetworkOf, setsOwnershipLabel } from '../utils/compose/compose-labels.utils';
import { readComposeLimits, writeComposeLimits } from '../utils/compose/compose-limits.utils';
import { withLocalStorage } from '../utils/compose/compose-local-storage.utils';
import { withOverlayMtu } from '../utils/compose/compose-networks.utils';
import { publishedComposePorts } from '../utils/compose/compose-ports.utils';
import { readComposeStorage, storageHints, unprotectedService } from '../utils/compose/compose-storage.utils';
import { ownedStackFile } from '../utils/swarms/owned-stack-file.utils';

import { MAX_HINTS, RESOLVED_FILE_MAX_BYTES } from './compose-files.constants';

function inspect(text: string, env: ComposeVariables = []): ComposeInspection {
  return {
    limits: readComposeLimits(text),
    hints: [...storageHints(readComposeStorage(text, env)), ...stackHints(text)].slice(0, MAX_HINTS),
  };
}

function check(text: string, { envText, env, portLimit }: ComposeCheckInput): ComposeCheck {
  return {
    ...inspect(text, env),
    storage: readComposeStorage(text, env),
    ports: publishedComposePorts(text, portLimit),
    reserved: setsOwnershipLabel(text) || setsOwnershipLabel(envText),
    moduleNetwork: moduleNetworkOf(text, env, 'decabill-'),
  };
}

export const COMPOSE_JOBS = {
  inspect,
  check,
  /** Of a compose file and its `.env`. */
  ownershipLabel: (...texts: string[]): boolean => texts.some(setsOwnershipLabel),
  /** Network of an add-on a compose project joins. Those on single servers are open to projects of customers. */
  moduleNetwork: (text: string, env: ComposeVariables): string | null => moduleNetworkOf(text, env, 'decabill-swarm-'),
  writeLimits: (text: string, limits: ComposeLimitsInput): string => writeComposeLimits(text, limits),
  /** Limits of a stack: written and checked at once. */
  limitStack: (text: string, limits: ComposeLimitsInput, input: ComposeCheckInput) => {
    const composeYaml = writeComposeLimits(text, limits);

    return { composeYaml, check: check(composeYaml, input) };
  },
  storage: (text: string, env: ComposeVariables): ComposeStorage => readComposeStorage(text, env),
  /** The file as it is sent to a swarm. */
  deployFile: (text: string, env: ComposeVariables, plan: ComposeStoragePlan, mtu: number | null): string => {
    const file = withLocalStorage(text, env, plan);

    return mtu === null ? file : withOverlayMtu(file, mtu, RESOLVED_FILE_MAX_BYTES);
  },
  /** What Docker's stack files have no place for, taken out of the file of an add-on. */
  ownedFile: (text: string, env: ComposeVariables, stack: string): OwnedStackFile =>
    ownedStackFile(text, env, stack, RESOLVED_FILE_MAX_BYTES),
  unprotected: (text: string, plan: { ids: string[]; pluginKeys: string[] }): string | null =>
    unprotectedService(text, plan, RESOLVED_FILE_MAX_BYTES),
};
