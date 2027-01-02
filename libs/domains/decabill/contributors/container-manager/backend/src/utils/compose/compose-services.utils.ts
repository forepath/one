import { type Document, isMap, YAMLMap } from 'yaml';

import { MAX_SERVICE_NAME_LENGTH } from '../../constants/compose-files.constants';
import { record } from '../json.utils';

import { ComposeDocumentError } from './compose-document-error.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { parseComposeDocument, readComposeYaml } from './compose-yaml.utils';

/** More than any real project has; lists count per service and option, with references resolved. */
const MAX_SERVICES = 200;
const MAX_LIST_ENTRIES = 1_000;

export function resolved(text: string, maxBytes?: number): Record<string, unknown> {
  const root = record(readComposeYaml(text, maxBytes));
  const services = Object.entries(record(root['services']));

  if (services.length > MAX_SERVICES) {
    throw new ComposeTooComplexError(`The compose file has more than ${MAX_SERVICES} services`);
  }

  for (const [name, service] of services) {
    if (name.length > MAX_SERVICE_NAME_LENGTH) throw new ComposeDocumentError('A service name is too long');

    if (Object.values(record(service)).some((value) => Array.isArray(value) && value.length > MAX_LIST_ENTRIES)) {
      throw new ComposeTooComplexError(`The service ${name} has a list with more than ${MAX_LIST_ENTRIES} entries`);
    }
  }

  return root;
}

export function editable(text: string, maxBytes?: number): Document {
  const document = parseComposeDocument(text, maxBytes);

  if (!isMap(document.contents)) throw new ComposeDocumentError('The compose file is not valid YAML');

  return document;
}

export function ensureMaps(document: Document, path: string[]): void {
  for (let depth = 1; depth <= path.length; depth += 1) {
    if (!isMap(document.getIn(path.slice(0, depth)))) document.setIn(path.slice(0, depth), new YAMLMap());
  }
}
