import { isIPv4 } from 'node:net';

import { SWARM_OBJECT_ID_PATTERN } from '../../constants/container-swarm.constants';
import { isComposeProjectName } from '../compose/compose-projects.utils';

export function address(value: string): string {
  if (!isIPv4(value)) throw new Error('Invalid node address');

  return value;
}

export function objectId(value: string): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(value)) throw new Error('Invalid swarm object id');

  return value;
}

export function stackName(value: string): string {
  if (!isComposeProjectName(value)) throw new Error('Invalid stack name');

  return value;
}

export function integer(value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Number out of range');

  return value;
}

export function cidr(value: string): string {
  if (!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(value)) throw new Error('Invalid address pool');

  return value;
}
