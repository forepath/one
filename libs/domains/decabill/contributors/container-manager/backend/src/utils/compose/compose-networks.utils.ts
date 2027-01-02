import { isMap, isScalar, type Pair, type YAMLMap } from 'yaml';

import { record } from '../json.utils';

import { editable, resolved } from './compose-services.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';

/** The file for the swarm may repeat what the customer wrote once. */
const MAX_DEPLOY_FILE_BYTES = 512 * 1024;
const OVERLAY_MTU_OPTION = 'com.docker.network.driver.mtu';

/**
 * Compose file as it is sent to a swarm: overlay networks of the stack get the MTU option that fits through
 * Interconnect (Docker assumes 1500 bytes). The stored file stays as the customer wrote it.
 */
export function withOverlayMtu(text: string, mtu: number, maxBytes?: number): string {
  const document = editable(text, maxBytes);
  const root = resolved(text, maxBytes);
  const networks = record(root['networks']);
  const names = new Set(Object.keys(networks));

  // Services without networks share `default`, which does not have to be declared.
  if (
    !names.has('default') &&
    Object.values(record(root['services'])).some((service) => record(service)['networks'] === undefined)
  ) {
    names.add('default');
  }

  let node = document.get('networks', true) as unknown;

  if (!isMap(node)) {
    // Missing, empty or a reference as a whole.
    node = document.createNode(networks);
    document.set('networks', node);
  }

  const map = node as YAMLMap;
  const pairs = new Map(map.items.map((pair) => [isScalar(pair.key) ? String(pair.key.value ?? '') : '', pair]));

  for (const name of names) {
    const definition = record(networks[name]);
    const driver = definition['driver'] ?? 'overlay';

    if (definition['external'] || driver !== 'overlay' || OVERLAY_MTU_OPTION in record(definition['driver_opts'])) {
      continue;
    }

    const pair = pairs.get(name);
    const options = { ...record(definition['driver_opts']), [OVERLAY_MTU_OPTION]: String(mtu) };

    if (isMap(pair?.value)) {
      // Changed in place: other parts of the file may refer to it.
      const own = pair.value.get('driver_opts', true);

      pair.value.set('driver', 'overlay');

      if (isMap(own)) own.set(OVERLAY_MTU_OPTION, String(mtu));
      else pair.value.set('driver_opts', document.createNode(options));
    } else {
      const value = document.createNode({ ...definition, driver: 'overlay', driver_opts: options });

      if (pair) pair.value = value;
      else map.items.push(document.createPair(name, value) as Pair);
    }
  }

  const result = document.toString({ lineWidth: 0 });

  if (Buffer.byteLength(result) > MAX_DEPLOY_FILE_BYTES) throw new ComposeTooComplexError();

  return result;
}
