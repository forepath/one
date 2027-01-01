import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { MAX_SWARM_STACK_VOLUMES } from '../constants/container-swarm-volumes.constants';
import {
  MAX_SWARM_NODES,
  MAX_SWARM_REPLICAS,
  SWARM_AVAILABILITIES,
  SWARM_ROLES,
  type SwarmAvailability,
  type SwarmNodeReason,
  type SwarmNodeState,
  type SwarmRole,
  type SwarmStackState,
  type SwarmState,
  type SwarmWarning,
} from '../constants/container-swarm.constants';
import type { ComposeServiceLimits, ContainerLimits, StackHint } from '../utils/container-compose-document.utils';
import type { SwarmRecoveryRefusal } from '../utils/container-swarm-state.utils';

import type { ContainerManagerOwnerDto } from './container-manager.dto';
import { SwarmStackVolumeChoiceDto, type SwarmVolumeDto } from './container-swarm-volume.dto';

// ---- requests ----

export class SwarmNodeAssignDto {
  @IsUUID('4')
  subscriptionId!: string;

  @IsUUID('4')
  itemId!: string;

  @IsIn(SWARM_ROLES)
  role!: SwarmRole;
}

export class SwarmCreateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  /** Interconnect network; cannot be changed later. */
  @IsUUID('4')
  networkId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_NODES)
  @ValidateNested({ each: true })
  @Type(() => SwarmNodeAssignDto)
  nodes?: SwarmNodeAssignDto[];
}

/** Administrators name the customer the swarm belongs to. */
export class AdminSwarmCreateDto extends SwarmCreateDto {
  @IsUUID('4')
  userId!: string;
}

export class SwarmUpdateDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class SwarmNodesAddDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SWARM_NODES)
  @ValidateNested({ each: true })
  @Type(() => SwarmNodeAssignDto)
  nodes!: SwarmNodeAssignDto[];
}

export class SwarmNodeUpdateDto {
  @IsOptional()
  @IsIn(SWARM_ROLES)
  role?: SwarmRole;

  @IsOptional()
  @IsIn(SWARM_AVAILABILITIES)
  availability?: SwarmAvailability;

  /** Services with local data stop: `confirm` of the answer that listed them. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  confirm?: string;
}

export class SwarmRecoveryRequestDto {
  /** Manager that starts the swarm again. */
  @IsUUID('4')
  nodeId!: string;

  /** Of the chosen manager in the recovery options: the caller has seen which managers are given up for it. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  confirm?: string;
}

export class SwarmStackSaveDto {
  @IsString()
  @MaxLength(131_072)
  composeYaml!: string;

  @IsOptional()
  @IsString()
  @MaxLength(65_536)
  env?: string;

  /** Choices for volumes with local data; the others get a server on their own. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => SwarmStackVolumeChoiceDto)
  volumes?: SwarmStackVolumeChoiceDto[];
}

/** Like a save, without saving. */
export class SwarmStackPreviewRequestDto extends SwarmStackSaveDto {
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9_-]{0,62}$/)
  name!: string;
}

export class SwarmStackCreateDto extends SwarmStackSaveDto {
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9_-]{0,62}$/)
  name!: string;
}

export class SwarmServiceScaleDto {
  @IsInt()
  @Min(0)
  @Max(MAX_SWARM_REPLICAS)
  replicas!: number;
}

export class SwarmListQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class SwarmOptionsQueryDto {
  @IsUUID('4')
  userId!: string;
}

/** Limits of one service or container; null or missing: no limit. */
export class ContainerLimitsDto {
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(1024)
  cpus?: number | null;

  @IsOptional()
  @IsInt()
  @Min(6 * 1024 * 1024)
  memoryBytes?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4_194_304)
  pids?: number | null;
}

export class ComposeLimitsUpdateDto {
  /** Limits per service; services that are left out keep theirs. */
  @IsObject()
  services!: Record<string, ContainerLimitsDto>;

  /** Compose projects only: pull newer images too. */
  @IsOptional()
  @IsBoolean()
  pull?: boolean;
}

// ---- responses ----

export interface SwarmNodeDto {
  id: string;
  subscriptionId: string;
  itemId: string;
  subscriptionNumber: string | null;
  /** Name the service is shown with. */
  name: string | null;
  hostname: string | null;
  role: SwarmRole;
  /** Differs from `role` until the change arrived. */
  actualRole: SwarmRole | null;
  availability: SwarmAvailability;
  state: SwarmNodeState;
  reason: SwarmNodeReason | null;
  error: string | null;
  leader: boolean;
  taskCount: number;
  address: string | null;
  /** Date the service ends when it was cancelled. */
  endsAt: string | null;
  joinedAt: string | null;
}

export interface SwarmDto {
  id: string;
  /** Owner (administrators only). */
  userId?: string;
  name: string;
  description: string;
  networkId: string;
  networkName: string | null;
  state: SwarmState;
  error: string | null;
  nodeCount: number;
  readyCount: number;
  managerCount: number;
  stackCount: number;
  warnings: SwarmWarning[];
  createdAt: string;
  startedAt: string | null;
}

export interface SwarmListDto {
  items: SwarmDto[];
  total: number;
}

export interface SwarmStackDto {
  id: string;
  name: string;
  state: SwarmStackState;
  error: string | null;
  /** Services with local data that Swarm no longer starts (`max_attempts` is used up): deploy the stack again. */
  stoppedServices: string[];
  /** Add-on that manages the stack: it is changed there only. */
  owner: ContainerManagerOwnerDto | null;
  lastDeployedAt: string | null;
  updatedAt: string;
}

export interface SwarmStackDetailDto extends SwarmStackDto {
  composeYaml: string;
  env: string;
  limits: ComposeServiceLimits[];
  hints: StackHint[];
  /** Local data of its services: where and why they are pinned. */
  volumes: SwarmVolumeDto[];
}

export interface SwarmDetailDto extends SwarmDto {
  nodes: SwarmNodeDto[];
  stacks: SwarmStackDto[];
  addressPool: string | null;
  /** MTU of the overlay networks. */
  mtu: number | null;
  /** Overlay network stacks and single containers can join. */
  sharedNetwork: string;
  recommendedManagers: number;
}

export interface SwarmServicePortDto {
  protocol: 'tcp' | 'udp';
  target: number;
  published: number | null;
}

export interface SwarmServiceTaskDto {
  id: string;
  name: string;
  /** Host name of the node. */
  node: string;
  dockerNodeId: string | null;
  state: string;
  since: string;
  desiredState: string;
  error: string | null;
}

export interface SwarmServiceDto {
  id: string;
  name: string;
  stack: string | null;
  image: string;
  mode: 'replicated' | 'global' | 'job';
  replicas: number;
  running: number;
  ports: SwarmServicePortDto[];
  limits: ContainerLimits;
  /** Add-on that manages its stack. */
  owner?: ContainerManagerOwnerDto | null;
  /** Keeps local data without the protection of Decabill (deployed by hand). */
  unprotected: boolean;
  tasks: SwarmServiceTaskDto[];
}

export interface SwarmServicesDto {
  services: SwarmServiceDto[];
  collectedAt: string;
}

export interface SwarmLogsDto {
  serviceId: string;
  lines: string[];
  truncated: boolean;
  tail: number;
  collectedAt: string;
}

export interface SwarmChangeDto {
  id: string;
  kind: string;
  status: 'done' | 'failed';
  details: Record<string, string | number | boolean>;
  error: string | null;
  actorUserId: string | null;
  asAdmin: boolean;
  createdAt: string;
}

/** Server that can be assigned to a swarm. */
export interface SwarmServerOptionDto {
  subscriptionId: string;
  itemId: string;
  subscriptionNumber: string | null;
  name: string | null;
  hostname: string | null;
  /** Swarm the server is in already. */
  swarmId: string | null;
  /** Interconnect networks it is a member of. */
  networkIds: string[];
  /** What is still missing: the server waits for it. */
  missing: Array<
    Extract<SwarmNodeReason, 'provisioning' | 'suspended' | 'containers_missing' | 'interconnect_missing'>
  >;
}

export interface SwarmOptionsDto {
  networks: Array<{ id: string; name: string; ipv4Cidr: string }>;
  servers: SwarmServerOptionDto[];
  /** Servers are added to the network when they join (otherwise only members of the network can be used). */
  canAddMembers: boolean;
}

/** Swarm group of the server's Containers tab. */
export interface ServiceSwarmDto {
  /** Owner of the service (administrators only). */
  userId?: string;
  swarm: SwarmDto | null;
  node: SwarmNodeDto | null;
  /** Interconnect is active on the server: it can be used in swarms. */
  available: boolean;
  /** Swarms of the customer the server could join. */
  joinable: Array<Pick<SwarmDto, 'id' | 'name' | 'networkId' | 'networkName' | 'state'>>;
}

export interface ComposeLimitsDto {
  services: ComposeServiceLimits[];
}

// ---- recovery ----

export interface SwarmRecoveryManagerDto {
  nodeId: string;
  name: string;
  answers: boolean;
  /** Can start the swarm again. */
  candidate: boolean;
  /** To be sent with the request; stands for this manager and exactly these managers in this state. */
  confirm: string | null;
}

/** Whether a swarm without a majority of its managers can start again with one of them, as the servers say right now. */
export interface SwarmRecoveryDto {
  possible: boolean;
  /** Why not. */
  reason: SwarmRecoveryRefusal | null;
  /** Managers Docker or Decabill counts; all but the chosen one have to join again. */
  managers: SwarmRecoveryManagerDto[];
}
