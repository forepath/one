import { MAX_SWARM_STACK_VOLUMES } from '@decabill/container-manager-api';
import type { AppServiceLimits, PortMode } from '@forepath/decabill/shared/util-app-store';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { AppVolumeChoiceDto } from './app-volume-choice.dto';

/**
 * Port, HTTP, dependency and network choices of an install or a settings change (validated in depth by the
 * service against the template).
 */
export class AppInstallationBindingsDto {
  /** `{ <port>: { mode, hostPort?, address? } }`. */
  @IsOptional()
  @IsObject()
  ports?: Record<string, { mode?: PortMode; hostPort?: number | null; address?: string | null }>;

  /** `{ <endpoint>: { enabled?, kind, grantId?, recordName?, fqdn? } }`. */
  @IsOptional()
  @IsObject()
  http?: Record<
    string,
    {
      enabled?: boolean;
      kind?: 'service' | 'random' | 'dns' | 'custom';
      grantId?: string;
      recordName?: string;
      fqdn?: string;
    }
  >;

  /** `{ <dependency>: { mode, installationId? } }`. */
  @IsOptional()
  @IsObject()
  dependencies?: Record<string, { mode?: 'bundled' | 'app'; installationId?: string }>;

  /** Existing Docker networks to join. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/, { each: true })
  networks?: string[];

  /**
   * `{ <service>: { cpus, memoryBytes, pids } }`, null: no limit. Left out: the suggestions of the template (new
   * installation) or no change.
   */
  @IsOptional()
  @IsObject()
  limits?: Record<string, Partial<AppServiceLimits>>;
}

export class AppInstallationCreateDto extends AppInstallationBindingsDto {
  @IsUUID('4')
  repositoryId!: string;

  @IsString()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/)
  app!: string;

  @IsString()
  @MaxLength(64)
  version!: string;

  /** Installation name (unique per service; the compose project is `as-<name>`). Generated when left out. */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/)
  name?: string;

  /** Customer values (`.env` entries of the template). */
  @IsOptional()
  @IsObject()
  values?: Record<string, string>;

  /** Swarms: choices for volumes with local data. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => AppVolumeChoiceDto)
  volumes?: AppVolumeChoiceDto[];
}

export class AppInstallationChangeDto extends AppInstallationBindingsDto {
  @IsOptional()
  @IsObject()
  values?: Record<string, string>;

  /** Generated values to create anew. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^[A-Z][A-Z0-9_]{0,63}$/, { each: true })
  regenerate?: string[];

  /** Swarms: choices for volumes with local data. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => AppVolumeChoiceDto)
  volumes?: AppVolumeChoiceDto[];
}

export class AppInstallationUpdateDto {
  @IsString()
  @MaxLength(64)
  version!: string;

  /** Swarms: choices for volumes with local data. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => AppVolumeChoiceDto)
  volumes?: AppVolumeChoiceDto[];
}

export class AppInstallationRemoveDto {
  /** Delete the volumes (data) as well. */
  @IsOptional()
  @IsBoolean()
  deleteData?: boolean;

  /** Installation name, typed to confirm deleting data. */
  @IsOptional()
  @IsString()
  @MaxLength(41)
  confirm?: string;
}

/** `GET .../application-store/installations` (admin): optional customer filter (owner of the installations). */
export class AppInstallationAdminQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;
}
