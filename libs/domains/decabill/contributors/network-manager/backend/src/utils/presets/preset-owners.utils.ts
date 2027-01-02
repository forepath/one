import { BadRequestException, ConflictException } from '@nestjs/common';

import { NETWORK_PRESET_NAME_CODE } from '../../constants/network-presets.constants';
import type { NetworkManagerPresetEntity } from '../../entities/network-manager-preset.entity';
import type { NetworkAccessOptions, NetworkTarget } from '../../types/network-manager.types';
import { isUniqueViolation } from '../network-errors.utils';

/** A preset of one customer never reaches the server of another one, not even by an admin's mistake. */
export function assertSameOwner(preset: NetworkManagerPresetEntity, target: NetworkTarget): void {
  if (preset.userId !== null && preset.userId !== target.ownerUserId) {
    throw new BadRequestException('The preset belongs to another customer');
  }
}

export function requireUser(actor: NetworkAccessOptions): string {
  if (!actor.userId) throw new BadRequestException('User not authenticated');

  return actor.userId;
}

export function changedMeanwhile(): ConflictException {
  return new ConflictException('The preset was changed meanwhile: load it again');
}

export async function uniqueName<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new ConflictException({
        message: 'A preset with this name exists already',
        code: NETWORK_PRESET_NAME_CODE,
      });
    }

    throw error;
  }
}
