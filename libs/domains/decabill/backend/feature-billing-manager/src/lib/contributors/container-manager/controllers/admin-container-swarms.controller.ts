import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import {
  type SwarmStackPreviewDto,
  SwarmVolumeDecisionDto,
  type SwarmVolumeDto,
  SwarmVolumeMoveDto,
} from '../dto/container-swarm-volume.dto';
import {
  AdminSwarmCreateDto,
  ComposeLimitsUpdateDto,
  SwarmListQueryDto,
  SwarmNodesAddDto,
  SwarmNodeUpdateDto,
  SwarmOptionsQueryDto,
  SwarmRecoveryRequestDto,
  SwarmServiceScaleDto,
  SwarmStackCreateDto,
  SwarmStackPreviewRequestDto,
  SwarmStackSaveDto,
  SwarmUpdateDto,
  type SwarmChangeDto,
  type SwarmDetailDto,
  type SwarmListDto,
  type SwarmLogsDto,
  type SwarmOptionsDto,
  type SwarmRecoveryDto,
  type SwarmServicesDto,
  type SwarmStackDetailDto,
} from '../dto/container-swarm.dto';
import { ContainerSwarmWorkloadsService } from '../services/container-swarm-workloads.service';
import { ContainerSwarmsService } from '../services/container-swarms.service';

import { adminActor, leaveOptions, uuidPipe } from './container-controller.utils';
import { CONTAINER_MANAGER_WRITE_THROTTLE } from './container-manager.controller';

/** Swarms of every customer for admins and managers. */
@Controller('admin/billing/contributor/addon/container-manager')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminContainerSwarmsController {
  constructor(
    private readonly swarms: ContainerSwarmsService,
    private readonly workloads: ContainerSwarmWorkloadsService,
  ) {}

  /** Swarms of every customer (owner, search, paging). */
  @RequireScopes('subscriptions:admin')
  @Get('swarms')
  async list(@Query() query: SwarmListQueryDto, @Req() req?: RequestWithUser): Promise<SwarmListDto> {
    return await this.swarms.list(query, adminActor(req));
  }

  /** Networks and servers of a customer a swarm can use. */
  @RequireScopes('subscriptions:admin')
  @Get('swarms/options')
  async options(@Query() query: SwarmOptionsQueryDto, @Req() req?: RequestWithUser): Promise<SwarmOptionsDto> {
    adminActor(req);

    return await this.swarms.options(query.userId);
  }

  /** Defines a swarm; it starts once two of its servers are ready. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: AdminSwarmCreateDto, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.swarms.create(dto, { ...adminActor(req), userId: dto.userId });
  }

  @RequireScopes('subscriptions:admin')
  @Get('swarms/:swarmId')
  async get(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.swarms.get(swarmId, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Patch('swarms/:swarmId')
  async update(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.update(swarmId, dto, adminActor(req));
  }

  /** Dissolves the swarm: every server leaves (`force=true`: without waiting for servers that do not answer). */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId')
  @HttpCode(HttpStatus.ACCEPTED)
  async dissolve(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Query('force') force?: string,
    @Query('confirm') confirm?: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.swarms.dissolve(swarmId, leaveOptions(force, confirm), adminActor(req));
  }

  /** Checks the servers now and tries failed stacks again. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/retry')
  @HttpCode(HttpStatus.OK)
  async retry(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.swarms.retry(swarmId, adminActor(req));
  }

  /** Whether a swarm without a majority of its managers can start again with one of them (asks the servers). */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Get('swarms/:swarmId/recovery')
  async recoveryOptions(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmRecoveryDto> {
    return await this.swarms.recoveryOptions(swarmId, adminActor(req));
  }

  /** Starts the swarm again with one manager; the others have to join again. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/recovery')
  @HttpCode(HttpStatus.ACCEPTED)
  async recover(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmRecoveryRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.recover(swarmId, dto, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Get('swarms/:swarmId/history')
  async history(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmChangeDto[]> {
    return await this.swarms.history(swarmId, adminActor(req));
  }

  /** Servers join (in the background, once they are ready). */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/nodes')
  @HttpCode(HttpStatus.OK)
  async addNodes(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmNodesAddDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.addNodes(swarmId, dto.nodes, adminActor(req));
  }

  /** Role and availability. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Patch('swarms/:swarmId/nodes/:nodeId')
  async updateNode(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('nodeId', uuidPipe) nodeId: string,
    @Body() dto: SwarmNodeUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.updateNode(swarmId, nodeId, dto, adminActor(req));
  }

  /** The server leaves after it was emptied (`force=true`: it does not answer any more). */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId/nodes/:nodeId')
  async removeNode(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('nodeId', uuidPipe) nodeId: string,
    @Query('force') force?: string,
    @Query('confirm') confirm?: string,
    @Query('formerManager') formerManager?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.removeNode(swarmId, nodeId, leaveOptions(force, confirm, formerManager), adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/stacks')
  @HttpCode(HttpStatus.CREATED)
  async createStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmStackCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.createStack(swarmId, dto, adminActor(req));
  }

  /** Compose file and `.env` (contains secrets: write scope). */
  @RequireScopes('subscriptions:admin')
  @Get('swarms/:swarmId/stacks/:stackId')
  async getStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.getStack(swarmId, stackId, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Put('swarms/:swarmId/stacks/:stackId')
  async updateStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Body() dto: SwarmStackSaveDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.updateStack(swarmId, stackId, dto, adminActor(req));
  }

  /** Writes limits into the compose file and deploys it. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Put('swarms/:swarmId/stacks/:stackId/limits')
  async updateStackLimits(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Body() dto: ComposeLimitsUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.updateStackLimits(swarmId, stackId, dto.services, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/stacks/:stackId/redeploy')
  @HttpCode(HttpStatus.OK)
  async redeployStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.redeployStack(swarmId, stackId, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId/stacks/:stackId')
  @HttpCode(HttpStatus.ACCEPTED)
  async removeStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.workloads.removeStack(swarmId, stackId, adminActor(req));
  }

  /** Local data of a stack: the servers it would be pinned to and what has to be decided. Saves nothing. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/stacks/preview')
  @HttpCode(HttpStatus.OK)
  async previewStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmStackPreviewRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackPreviewDto> {
    return await this.workloads.previewStack(swarmId, dto, adminActor(req));
  }

  /** Volumes with local data, where they are and what they wait for. */
  @RequireScopes('subscriptions:admin')
  @Get('swarms/:swarmId/volumes')
  async listVolumes(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.listVolumes(swarmId, adminActor(req));
  }

  /** Takes over data that was found, starts empty, or goes on with older data. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/volumes/:volumeId/decision')
  @HttpCode(HttpStatus.OK)
  async decideVolume(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: SwarmVolumeDecisionDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.decideVolume(swarmId, volumeId, dto, adminActor(req));
  }

  /** Pins a volume to another server, on which it was restored or shall start empty. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/volumes/:volumeId/move')
  @HttpCode(HttpStatus.OK)
  async moveVolume(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: SwarmVolumeMoveDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.moveVolume(swarmId, volumeId, dto, adminActor(req));
  }

  /** Deletes data nobody uses; without `confirm` the answer (409) shows what would go. */
  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId/volumes/:volumeId')
  @HttpCode(HttpStatus.OK)
  async deleteVolume(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Query('confirm') confirm?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.deleteVolume(swarmId, volumeId, confirm, adminActor(req));
  }

  /** Services with their tasks, read live from a manager. */
  @RequireScopes('subscriptions:admin')
  @Get('swarms/:swarmId/services')
  async listServices(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmServicesDto> {
    return await this.workloads.listServices(swarmId, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/services/:serviceId/scale')
  @HttpCode(HttpStatus.NO_CONTENT)
  async scaleService(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Body() dto: SwarmServiceScaleDto,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.workloads.scaleService(swarmId, serviceId, dto.replicas, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/services/:serviceId/restart')
  @HttpCode(HttpStatus.NO_CONTENT)
  async restartService(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.workloads.restartService(swarmId, serviceId, adminActor(req));
  }

  @RequireScopes('subscriptions:admin')
  @Get('swarms/:swarmId/services/:serviceId/logs')
  async serviceLogs(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Query('tail') tail?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmLogsDto> {
    return await this.workloads.serviceLogs(swarmId, serviceId, tail ? Number(tail) : undefined, adminActor(req));
  }
}
