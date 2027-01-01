import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

import {
  MAX_SWARM_VOLUME_KEY_LENGTH,
  SWARM_VOLUME_REASONS,
  SWARM_VOLUME_STATES,
  type SwarmVolumeCopyState,
  type SwarmVolumeKind,
  type SwarmVolumeReason,
  type SwarmVolumeState,
} from '../constants/container-swarm-volumes.constants';
import { MAX_SWARM_NODES } from '../constants/container-swarm.constants';

// ---- requests ----

/** What the customer chose for one volume of a stack with local data. */
export class SwarmStackVolumeChoiceDto {
  /** Name of the volume in the file, or its path on the server. */
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_SWARM_VOLUME_KEY_LENGTH)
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

export const SWARM_VOLUME_ACTIONS = ['take_over', 'start_empty', 'accept'] as const;

/** What a volume waits for: a decision has to send back exactly what the volume list showed. */
export class SwarmVolumeQuestionDto {
  @IsIn(SWARM_VOLUME_STATES)
  state!: SwarmVolumeState;

  @IsOptional()
  @IsIn(SWARM_VOLUME_REASONS)
  reason!: SwarmVolumeReason | null;

  /** Servers it is about; empty while the volume is on none. */
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_NODES)
  @IsUUID('4', { each: true })
  itemIds!: string[];

  /** Servers that could not be searched for earlier data: the answer goes on without them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_NODES)
  @IsUUID('4', { each: true })
  unchecked?: string[];
}

export class SwarmVolumeDecisionDto {
  @IsIn(SWARM_VOLUME_ACTIONS)
  action!: (typeof SWARM_VOLUME_ACTIONS)[number];

  /** `question` of the volume as it was shown: when it is another one by now, nothing happens. */
  @IsDefined()
  @ValidateNested()
  @Type(() => SwarmVolumeQuestionDto)
  question!: SwarmVolumeQuestionDto;

  /** `take_over`: where the data was found. */
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  source?: string;
}

export class SwarmVolumeMoveDto {
  @IsUUID('4')
  itemId!: string;

  /**
   * `restored`: the volume was restored on that server. `empty`: start there without data. `current`: cancels an open
   * move; the server is the one that still has the data.
   */
  @IsIn(['restored', 'empty', 'current'])
  data!: 'restored' | 'empty' | 'current';

  /** The old server does not answer and is switched off. */
  @IsOptional()
  @IsBoolean()
  serverOff?: boolean;

  /** Use the restored data although it is older than the last known state. */
  @IsOptional()
  @IsBoolean()
  acceptOlder?: boolean;

  /** `restored`: from the answer that showed when the data was restored and how old the backup is. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  confirm?: string;
}

// ---- responses ----

export interface SwarmVolumeDto {
  id: string;
  /** Null: the file names the Docker volume itself, so every stack means the same one. */
  stack: string | null;
  key: string;
  kind: SwarmVolumeKind;
  path: string | null;
  /** Directory on the server. */
  directory: string;
  fromImage: boolean;
  /** Global service: separate data on every server. */
  perServer: boolean;
  /** Names as Docker shows them; empty: kept, but not used. */
  services: string[];
  itemId: string | null;
  serverName: string | null;
  state: SwarmVolumeState;
  reason: SwarmVolumeReason | null;
  /**
   * `name`: kept volume (`source` is `volume:<id>`); `usable` false: the volume cannot go on with it. `bytes`: null when
   * not measured.
   */
  candidates: Array<{
    itemId: string;
    serverName: string;
    source: string;
    bytes: number | null;
    name?: string;
    usable?: false;
  }>;
  /** Servers that could not be searched for earlier data: they may have some. */
  unchecked: Array<{ itemId: string; serverName: string }>;
  /** Null: nothing has to be decided. */
  question: SwarmVolumeQuestionDto | null;
  placedAt: string | null;
  copies: SwarmVolumeCopyDto[];
}

export interface SwarmVolumeCopyDto {
  itemId: string;
  serverName: string | null;
  state: SwarmVolumeCopyState;
  seenAt: string | null;
  /** Last restore into it, and when that backup was made (null: not known). */
  restoredAt: string | null;
  backupAt: string | null;
}

/** Data that was restored on the target of a move. */
export interface SwarmRestoredVolumeDto {
  id: string;
  key: string;
  restoredAt: string | null;
  backupAt: string | null;
}

/** What a deletion deletes: everything of a volume nobody uses, or the old copies of one that moved away. */
export interface SwarmDeletedVolumeDto {
  id: string;
  key: string;
  kind: SwarmVolumeKind;
  /** Path of the customer: it stays with everything in it. */
  path: string | null;
  /** The entry goes as well. */
  entry: boolean;
  copies: Array<{
    itemId: string;
    serverName: string | null;
    state: SwarmVolumeCopyState;
    /** Null: never used, or the folder is not there any more. */
    lastUsedAt: string | null;
    /** The server itself was deleted, and the data with it: only the entry is left. */
    serverGone: boolean;
  }>;
  /** Servers that could not be asked (silent or suspended): a copy may stay there in `directory`, without an entry. */
  skipped: Array<{ itemId: string; serverName: string | null }>;
  directory: string;
}

/** Volume of a stack before it is saved. */
export interface SwarmStackVolumeDto {
  key: string;
  kind: SwarmVolumeKind;
  path: string | null;
  fromImage: boolean;
  perServer: boolean;
  services: string[];
  isNew: boolean;
  /** Its data is on the server already. */
  fixed: boolean;
  itemId: string | null;
  serverName: string | null;
  /** Servers that can be chosen. */
  servers: string[];
  /** `renamed`: kept data may belong to it. `per_server`: separate data on every server has to be confirmed. */
  question: 'renamed' | 'per_server' | null;
  /** `usable` false: the volume cannot go on with this data, `startEmpty` confirms that it starts without. */
  kept: Array<{ volumeId: string; stack: string | null; key: string; serverName: string | null; usable: boolean }>;
}

export interface SwarmStackPreviewDto {
  volumes: SwarmStackVolumeDto[];
}

/** Volume whose services a change stops. */
export interface SwarmAffectedVolumeDto {
  id: string;
  stack: string | null;
  key: string;
  services: string[];
  serverName: string | null;
}
