import type { SwarmActor } from '@decabill/container-manager-api';
import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  SWARM_LIMIT_REACHED_CODE,
  SWARM_NAME_PATTERN,
  SWARM_RECOVERING_CODE,
  SWARM_SERVICE_TAKEN_CODE,
} from '../../constants/container-swarm.constants';

export function requireUser(actor: SwarmActor): string {
  if (!actor.userId) throw new BadRequestException('User not authenticated');

  return actor.userId;
}

export function checkedName(raw: string): string {
  const name = raw.trim();

  if (!name || name.length > 64 || !SWARM_NAME_PATTERN.test(name)) {
    throw new BadRequestException('The name may use letters, digits, spaces and _ . , : ( ) / + -');
  }

  return name;
}

export function recovering(): ConflictException {
  return new ConflictException({ message: 'The swarm is being recovered', code: SWARM_RECOVERING_CODE });
}

export function limitReached(message: string): ConflictException {
  return new ConflictException({ message, code: SWARM_LIMIT_REACHED_CODE });
}

export function serviceTaken(): ConflictException {
  return new ConflictException({
    message: 'A server can be part of one swarm only',
    code: SWARM_SERVICE_TAKEN_CODE,
  });
}
