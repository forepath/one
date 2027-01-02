import { createHash } from 'node:crypto';

import { parse, stringify } from 'yaml';

import type { OwnedStackFile } from '../../types/swarm-stacks.types';
import { ComposeDocumentError } from '../compose/compose-document-error.utils';
import { resolveVariables } from '../compose/compose-variables.utils';
import { record } from '../json.utils';

import { stackName } from './swarm-script-values.utils';

const NO_NEW_PRIVILEGES = /^no-new-privileges(?:[:=]true)?$/;
/** Docker refuses larger configs. */
const MAX_CONFIG_BYTES = 500 * 1024;
const CONFIG_NAME_LENGTH = 64;

/**
 * Configs become files with a name that holds their content: Docker refuses to change a config, and a service only
 * gets new content through another one.
 */
export function ownedStackFile(
  text: string,
  env: ReadonlyArray<readonly [string, string]>,
  stack: string,
  maxBytes: number,
): OwnedStackFile {
  if (Buffer.byteLength(text) > maxBytes) throw new ComposeDocumentError('The stack file is too large');

  const root = record(parse(text, { schema: 'core', merge: true, maxAliasCount: 100 }));
  const variables = new Map(env);
  const definitions = record(root['configs']);
  const configs: OwnedStackFile['configs'] = [];
  const noNewPrivileges: string[] = [];

  for (const [key, raw] of Object.entries(definitions)) {
    const { content, ...definition } = record(raw);

    if (typeof content !== 'string') throw new ComposeDocumentError(`The config ${key.slice(0, 60)} has no content`);

    const resolved = resolveVariables(content, variables, 0, MAX_CONFIG_BYTES);

    if (Buffer.byteLength(resolved) > MAX_CONFIG_BYTES) {
      throw new ComposeDocumentError(`The config ${key.slice(0, 60)} is too large`);
    }

    const hash = createHash('sha256').update(resolved).digest('hex').slice(0, 16);
    const name = `${`${stackName(stack)}_${key}`.slice(0, CONFIG_NAME_LENGTH - hash.length - 1)}_${hash}`;

    definitions[key] = { ...definition, name, file: `./c${configs.length}` };
    configs.push({ name, content: resolved });
  }

  for (const [name, raw] of Object.entries(record(root['services']))) {
    const service = record(raw);
    const options = [service['security_opt'] ?? []].flat().map(String);

    if (options.length === 0) continue;

    const lost = options.find((option) => !NO_NEW_PRIVILEGES.test(option));

    // Docker would drop it with nothing but a warning.
    if (lost) throw new ComposeDocumentError(`security_opt ${lost.slice(0, 60)} does not exist in a swarm`);

    delete service['security_opt'];
    noNewPrivileges.push(`${stackName(stack)}_${name}`);
  }

  return {
    composeYaml: stringify(root, { aliasDuplicateObjects: false, lineWidth: 0 }),
    configs,
    noNewPrivileges,
    networks: Object.entries(record(root['networks'])).flatMap(([key, raw]) => {
      const network = record(raw);

      return network['external'] === true ? [String(network['name'] ?? key)] : [];
    }),
  };
}
