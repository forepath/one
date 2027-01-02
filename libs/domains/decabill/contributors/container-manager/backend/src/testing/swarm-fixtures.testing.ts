import { randomUUID } from 'node:crypto';

import type { SwarmActor } from '@decabill/container-manager-api';

export const USER = 'user-1';
export const NETWORK = randomUUID();
export const actor: SwarmActor = { userId: USER, actorUserId: USER };
export const COMPOSE = 'services:\n  web:\n    image: nginx # keep\n    ports:\n      - "8080:80"\n';
