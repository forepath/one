import type { ContainerProjectOwner } from '@decabill/container-manager-api';
import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  MAX_SWARM_PUBLISHED_PORTS,
  MAX_SWARM_STACKS,
  SWARM_LIMIT_REACHED_CODE,
  SWARM_OBJECT_ID_PATTERN,
  SWARM_TOO_MANY_PORTS_CODE,
} from '../../constants/container-swarm.constants';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import type { ComposeCheckInput, ComposeJobOwner } from '../../types/compose-files.types';
import { composeFileException } from '../compose/compose-project-checks.utils';
import { parseEnvFile } from '../compose/env-file.utils';
import { TooManyPortsError } from '../compose/too-many-ports-error.utils';

export function assertRoomFor(name: string, stacks: readonly ContainerSwarmStackEntity[]): void {
  if (stacks.some((stack) => stack.name === name)) {
    throw new ConflictException(`A stack named ${name} already exists in this swarm`);
  }

  if (stacks.length >= MAX_SWARM_STACKS) {
    throw new ConflictException({
      message: `At most ${MAX_SWARM_STACKS} stacks are allowed per swarm`,
      code: SWARM_LIMIT_REACHED_CODE,
    });
  }
}

export function isOwnedBy(stack: ContainerSwarmStackEntity, { module, ref }: ContainerProjectOwner): boolean {
  return stack.ownerModule === module && stack.ownerRef === ref;
}

export function assertNotRemoving(stack: ContainerSwarmStackEntity): void {
  if (stack.state === 'removing') throw new ConflictException('The stack is being removed');
}

export function checkInput(envText: string): ComposeCheckInput {
  return { envText, env: parseEnvFile(envText), portLimit: MAX_SWARM_PUBLISHED_PORTS };
}

export function tooManyPorts(): BadRequestException {
  return new BadRequestException({
    message: `At most ${MAX_SWARM_PUBLISHED_PORTS} published ports are allowed per swarm`,
    code: SWARM_TOO_MANY_PORTS_CODE,
  });
}

export function serviceObjectId(raw: string): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(raw)) throw new BadRequestException('Invalid service id');

  return raw;
}

export function busySwarm(): ConflictException {
  return new ConflictException('The swarm is being changed at the moment: try again shortly');
}

export function stackCustomerOf(swarm: ContainerSwarmEntity): ComposeJobOwner {
  return { customer: swarm.userId };
}

/** Problems of the file are the customer's to solve. */
export async function customerErrors<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof TooManyPortsError) throw tooManyPorts();

    throw composeFileException(error) ?? error;
  }
}
