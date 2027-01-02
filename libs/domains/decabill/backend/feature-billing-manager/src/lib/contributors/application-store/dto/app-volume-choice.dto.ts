import type { SwarmStackVolumeChoice } from '@decabill/container-manager-api';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const MAX_VOLUME_KEY_LENGTH = 300;

/** What the customer decided about a volume of an application, see `SwarmStackVolumeChoice`. */
export class AppVolumeChoiceDto implements SwarmStackVolumeChoice {
  /** Name of the volume in the file, or its path on the server. */
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_VOLUME_KEY_LENGTH)
  key!: string;

  /** Server (service id) it is pinned to; without it Decabill chooses one. */
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  /** Kept volume whose data continues under this name. */
  @IsOptional()
  @IsUUID()
  volumeId?: string;

  /** Do not use any kept volume. */
  @IsOptional()
  @IsBoolean()
  startEmpty?: boolean;

  /** Global services: every server has data of its own. */
  @IsOptional()
  @IsBoolean()
  perServer?: boolean;
}
