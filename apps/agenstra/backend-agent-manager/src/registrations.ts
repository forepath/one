import { checkManagerRegistrations } from '@forepath/agenstra/backend/feature-agent-manager';
import type { ExternalRegistration, RegistrationSet } from '@forepath/shared/backend/util-contributors';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';

/** Areas and contributors that are built in, and those that the operator has installed. */
export function createRegistrations(external: readonly ExternalRegistration[] = []): RegistrationSet {
  return checkManagerRegistrations([...AREAS, ...CONTRIBUTORS], external);
}
