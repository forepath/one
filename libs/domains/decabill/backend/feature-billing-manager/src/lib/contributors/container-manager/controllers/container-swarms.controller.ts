import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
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
  ComposeLimitsUpdateDto,
  SwarmCreateDto,
  SwarmListQueryDto,
  SwarmNodesAddDto,
  SwarmNodeUpdateDto,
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

import { customerActor, leaveOptions, uuidPipe } from './container-controller.utils';
import { CONTAINER_MANAGER_WRITE_THROTTLE } from './container-manager.controller';

/** Docker swarms across the caller's servers. Changes are stored first and reach the servers in the background. */
@SignedIn()
@Controller('contributor/addon/container-manager')
export class ContainerSwarmsController {
  constructor(
    private readonly swarms: ContainerSwarmsService,
    private readonly workloads: ContainerSwarmWorkloadsService,
  ) {}

  /** Swarms of the caller. */
  @RequireScopes('subscriptions:read')
  @Get('swarms')
  async list(@Query() query: SwarmListQueryDto, @Req() req?: RequestWithUser): Promise<SwarmListDto> {
    return await this.swarms.list(query, customerActor(req));
  }

  /** Networks and servers a swarm can use. */
  @RequireScopes('subscriptions:read')
  @Get('swarms/options')
  async options(@Req() req?: RequestWithUser): Promise<SwarmOptionsDto> {
    return await this.swarms.options(customerActor(req).userId);
  }

  /** Defines a swarm; it starts once two of its servers are ready. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: SwarmCreateDto, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.swarms.create(dto, customerActor(req));
  }

  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId')
  async get(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.swarms.get(swarmId, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Patch('swarms/:swarmId')
  async update(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.update(swarmId, dto, customerActor(req));
  }

  /** Dissolves the swarm: every server leaves (`force=true`: without waiting for servers that do not answer). */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId')
  @HttpCode(HttpStatus.ACCEPTED)
  async dissolve(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Query('force') force?: string,
    @Query('confirm') confirm?: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.swarms.dissolve(swarmId, leaveOptions(force, confirm), customerActor(req));
  }

  /** Checks the servers now and tries failed stacks again. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/retry')
  @HttpCode(HttpStatus.OK)
  async retry(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.swarms.retry(swarmId, customerActor(req));
  }

  /** Whether a swarm without a majority of its managers can start again with one of them (asks the servers). */
  @RequireScopes('subscriptions:read')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Get('swarms/:swarmId/recovery')
  async recoveryOptions(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmRecoveryDto> {
    return await this.swarms.recoveryOptions(swarmId, customerActor(req));
  }

  /** Starts the swarm again with one manager; the others have to join again. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/recovery')
  @HttpCode(HttpStatus.ACCEPTED)
  async recover(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmRecoveryRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.recover(swarmId, dto, customerActor(req));
  }

  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/history')
  async history(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmChangeDto[]> {
    return await this.swarms.history(swarmId, customerActor(req));
  }

  /** Servers join (in the background, once they are ready). */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/nodes')
  @HttpCode(HttpStatus.OK)
  async addNodes(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmNodesAddDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.addNodes(swarmId, dto.nodes, customerActor(req));
  }

  /** Role and availability. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Patch('swarms/:swarmId/nodes/:nodeId')
  async updateNode(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('nodeId', uuidPipe) nodeId: string,
    @Body() dto: SwarmNodeUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.swarms.updateNode(swarmId, nodeId, dto, customerActor(req));
  }

  /** The server leaves after it was emptied (`force=true`: it does not answer any more). */
  @RequireScopes('subscriptions:write')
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
    return await this.swarms.removeNode(
      swarmId,
      nodeId,
      leaveOptions(force, confirm, formerManager),
      customerActor(req),
    );
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/stacks')
  @HttpCode(HttpStatus.CREATED)
  async createStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmStackCreateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.createStack(swarmId, dto, customerActor(req));
  }

  /** Compose file and `.env` (contains secrets: write scope). */
  @RequireScopes('subscriptions:write')
  @Get('swarms/:swarmId/stacks/:stackId')
  async getStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.getStack(swarmId, stackId, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Put('swarms/:swarmId/stacks/:stackId')
  async updateStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Body() dto: SwarmStackSaveDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.updateStack(swarmId, stackId, dto, customerActor(req));
  }

  /** Writes limits into the compose file and deploys it. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Put('swarms/:swarmId/stacks/:stackId/limits')
  async updateStackLimits(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Body() dto: ComposeLimitsUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.updateStackLimits(swarmId, stackId, dto.services, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/stacks/:stackId/redeploy')
  @HttpCode(HttpStatus.OK)
  async redeployStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.workloads.redeployStack(swarmId, stackId, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId/stacks/:stackId')
  @HttpCode(HttpStatus.ACCEPTED)
  async removeStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.workloads.removeStack(swarmId, stackId, customerActor(req));
  }

  /** Local data of a stack: the servers it would be pinned to and what has to be decided. Saves nothing. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/stacks/preview')
  @HttpCode(HttpStatus.OK)
  async previewStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmStackPreviewRequestDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackPreviewDto> {
    return await this.workloads.previewStack(swarmId, dto, customerActor(req));
  }

  /** Volumes with local data, where they are and what they wait for. */
  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/volumes')
  async listVolumes(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.listVolumes(swarmId, customerActor(req));
  }

  /** Takes over data that was found, starts empty, or goes on with older data. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/volumes/:volumeId/decision')
  @HttpCode(HttpStatus.OK)
  async decideVolume(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: SwarmVolumeDecisionDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.decideVolume(swarmId, volumeId, dto, customerActor(req));
  }

  /** Pins a volume to another server, on which it was restored or shall start empty. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/volumes/:volumeId/move')
  @HttpCode(HttpStatus.OK)
  async moveVolume(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Body() dto: SwarmVolumeMoveDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.moveVolume(swarmId, volumeId, dto, customerActor(req));
  }

  /** Deletes data nobody uses; without `confirm` the answer (409) shows what would go. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Delete('swarms/:swarmId/volumes/:volumeId')
  @HttpCode(HttpStatus.OK)
  async deleteVolume(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('volumeId', uuidPipe) volumeId: string,
    @Query('confirm') confirm?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.workloads.deleteVolume(swarmId, volumeId, confirm, customerActor(req));
  }

  /** Services with their tasks, read live from a manager. */
  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/services')
  async listServices(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmServicesDto> {
    return await this.workloads.listServices(swarmId, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/services/:serviceId/scale')
  @HttpCode(HttpStatus.NO_CONTENT)
  async scaleService(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Body() dto: SwarmServiceScaleDto,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.workloads.scaleService(swarmId, serviceId, dto.replicas, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/services/:serviceId/restart')
  @HttpCode(HttpStatus.NO_CONTENT)
  async restartService(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    await this.workloads.restartService(swarmId, serviceId, customerActor(req));
  }

  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/services/:serviceId/logs')
  async serviceLogs(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Query('tail') tail?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmLogsDto> {
    return await this.workloads.serviceLogs(swarmId, serviceId, tail ? Number(tail) : undefined, customerActor(req));
  }
}
