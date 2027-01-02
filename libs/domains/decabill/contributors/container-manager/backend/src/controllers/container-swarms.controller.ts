import type { RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/shared/backend/util-access';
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

import { CONTAINER_MANAGER_WRITE_THROTTLE, uuidPipe } from '../constants/container-requests.constants';
import {
  type SwarmStackPreviewDto,
  SwarmVolumeDecisionDto,
  type SwarmVolumeDto,
  SwarmVolumeMoveDto,
} from '../dto/container-swarm-volume.dto';
import {
  ComposeLimitsUpdateDto,
  type SwarmChangeDto,
  SwarmCreateDto,
  type SwarmDetailDto,
  type SwarmListDto,
  SwarmListQueryDto,
  type SwarmLogsDto,
  SwarmNodesAddDto,
  SwarmNodeUpdateDto,
  type SwarmOptionsDto,
  type SwarmRecoveryDto,
  SwarmRecoveryRequestDto,
  SwarmServiceScaleDto,
  type SwarmServicesDto,
  SwarmStackCreateDto,
  type SwarmStackDetailDto,
  SwarmStackPreviewRequestDto,
  SwarmStackSaveDto,
  SwarmUpdateDto,
} from '../dto/container-swarm.dto';
import { ContainerSwarmStackServicesService } from '../services/stacks/container-swarm-stack-services.service';
import { ContainerSwarmStacksService } from '../services/stacks/container-swarm-stacks.service';
import { ContainerSwarmLifecycleService } from '../services/swarms/container-swarm-lifecycle.service';
import { ContainerSwarmNodesService } from '../services/swarms/container-swarm-nodes.service';
import { ContainerSwarmQueriesService } from '../services/swarms/container-swarm-queries.service';
import { ContainerSwarmVolumeActionsService } from '../services/volumes/container-swarm-volume-actions.service';
import { customerActor, leaveOptions } from '../utils/container-requests.utils';

/** Docker swarms across the caller's servers. Changes are stored first and reach the servers in the background. */
@SignedIn()
@Controller('contributor/addon/container-manager')
export class ContainerSwarmsController {
  constructor(
    private readonly queries: ContainerSwarmQueriesService,
    private readonly lifecycle: ContainerSwarmLifecycleService,
    private readonly swarmNodes: ContainerSwarmNodesService,
    private readonly stackActions: ContainerSwarmStacksService,
    private readonly volumeActions: ContainerSwarmVolumeActionsService,
    private readonly stackServices: ContainerSwarmStackServicesService,
  ) {}

  /** Swarms of the caller. */
  @RequireScopes('subscriptions:read')
  @Get('swarms')
  async list(@Query() query: SwarmListQueryDto, @Req() req?: RequestWithUser): Promise<SwarmListDto> {
    return await this.queries.list(query, customerActor(req));
  }

  /** Networks and servers a swarm can use. */
  @RequireScopes('subscriptions:read')
  @Get('swarms/options')
  async options(@Req() req?: RequestWithUser): Promise<SwarmOptionsDto> {
    return await this.queries.options(customerActor(req).userId);
  }

  /** Defines a swarm; it starts once two of its servers are ready. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: SwarmCreateDto, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.lifecycle.create(dto, customerActor(req));
  }

  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId')
  async get(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.queries.get(swarmId, customerActor(req));
  }

  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Patch('swarms/:swarmId')
  async update(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Body() dto: SwarmUpdateDto,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmDetailDto> {
    return await this.lifecycle.update(swarmId, dto, customerActor(req));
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
    await this.lifecycle.dissolve(swarmId, leaveOptions(force, confirm), customerActor(req));
  }

  /** Checks the servers now and tries failed stacks again. */
  @RequireScopes('subscriptions:write')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Post('swarms/:swarmId/retry')
  @HttpCode(HttpStatus.OK)
  async retry(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmDetailDto> {
    return await this.lifecycle.retry(swarmId, customerActor(req));
  }

  /** Whether a swarm without a majority of its managers can start again with one of them (asks the servers). */
  @RequireScopes('subscriptions:read')
  @Throttle(CONTAINER_MANAGER_WRITE_THROTTLE)
  @Get('swarms/:swarmId/recovery')
  async recoveryOptions(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmRecoveryDto> {
    return await this.lifecycle.recoveryOptions(swarmId, customerActor(req));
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
    return await this.lifecycle.recover(swarmId, dto, customerActor(req));
  }

  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/history')
  async history(@Param('swarmId', uuidPipe) swarmId: string, @Req() req?: RequestWithUser): Promise<SwarmChangeDto[]> {
    return await this.queries.history(swarmId, customerActor(req));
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
    return await this.swarmNodes.addNodes(swarmId, dto.nodes, customerActor(req));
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
    return await this.swarmNodes.updateNode(swarmId, nodeId, dto, customerActor(req));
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
    return await this.swarmNodes.removeNode(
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
    return await this.stackActions.createStack(swarmId, dto, customerActor(req));
  }

  /** Compose file and `.env` (contains secrets: write scope). */
  @RequireScopes('subscriptions:write')
  @Get('swarms/:swarmId/stacks/:stackId')
  async getStack(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('stackId', uuidPipe) stackId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmStackDetailDto> {
    return await this.stackActions.getStack(swarmId, stackId, customerActor(req));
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
    return await this.stackActions.updateStack(swarmId, stackId, dto, customerActor(req));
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
    return await this.stackActions.updateStackLimits(swarmId, stackId, dto.services, customerActor(req));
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
    return await this.stackActions.redeployStack(swarmId, stackId, customerActor(req));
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
    await this.stackActions.removeStack(swarmId, stackId, customerActor(req));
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
    return await this.stackActions.previewStack(swarmId, dto, customerActor(req));
  }

  /** Volumes with local data, where they are and what they wait for. */
  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/volumes')
  async listVolumes(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmVolumeDto[]> {
    return await this.volumeActions.listVolumes(swarmId, customerActor(req));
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
    return await this.volumeActions.decideVolume(swarmId, volumeId, dto, customerActor(req));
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
    return await this.volumeActions.moveVolume(swarmId, volumeId, dto, customerActor(req));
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
    return await this.volumeActions.deleteVolume(swarmId, volumeId, confirm, customerActor(req));
  }

  /** Services with their tasks, read live from a manager. */
  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/services')
  async listServices(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmServicesDto> {
    return await this.stackServices.listServices(swarmId, customerActor(req));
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
    await this.stackServices.scaleService(swarmId, serviceId, dto.replicas, customerActor(req));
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
    await this.stackServices.restartService(swarmId, serviceId, customerActor(req));
  }

  @RequireScopes('subscriptions:read')
  @Get('swarms/:swarmId/services/:serviceId/logs')
  async serviceLogs(
    @Param('swarmId', uuidPipe) swarmId: string,
    @Param('serviceId') serviceId: string,
    @Query('tail') tail?: string,
    @Req() req?: RequestWithUser,
  ): Promise<SwarmLogsDto> {
    return await this.stackServices.serviceLogs(
      swarmId,
      serviceId,
      tail ? Number(tail) : undefined,
      customerActor(req),
    );
  }
}
