import { DOMAIN_UPDATE_KINDS } from '../constants/domain-requests.constants';
import type { DomainChangeKind, DomainUpdate } from '../types/domain-requests.types';

/** Whether the server answers the change with the changed domain. */
export const isDomainUpdate = (kind: DomainChangeKind): kind is DomainUpdate['kind'] =>
  (DOMAIN_UPDATE_KINDS as readonly string[]).includes(kind);
