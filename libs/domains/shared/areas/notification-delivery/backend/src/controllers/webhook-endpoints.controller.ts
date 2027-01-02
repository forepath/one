import { REQUIRE_SCOPES_KEY, SignedIn } from '@forepath/shared/backend/util-access';
import { Protected, Unprotected } from '@forepath/shared/backend/util-versions';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';

import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import { WEBHOOK_ENDPOINT_VERSION } from '../constants/webhook-versions.constants';
import { CreateWebhookEndpointDto } from '../dto/create-webhook-endpoint.dto';
import { PaginatedWebhookDeliveriesResponseDto } from '../dto/paginated-webhook-deliveries-response.dto';
import { RotateWebhookSigningSecretDto } from '../dto/rotate-webhook-signing-secret.dto';
import { UpdateWebhookEndpointDto } from '../dto/update-webhook-endpoint.dto';
import { WebhookDeliveryResponseDto } from '../dto/webhook-delivery-response.dto';
import { WebhookEndpointResponseDto } from '../dto/webhook-endpoint-response.dto';
import { WebhookEventTypeResponseDto } from '../dto/webhook-event-type-response.dto';
import { NotificationDispatcherService } from '../services/notification-dispatcher.service';
import { WebhookDeliveryService } from '../services/webhook-delivery.service';
import { WebhookEndpointService } from '../services/webhook-endpoint.service';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

/** The application sets the path, see `createNotificationDeliveryArea`. */
@SignedIn()
@Controller()
@SetMetadata(REQUIRE_SCOPES_KEY, ['webhooks:admin'])
export class WebhookEndpointsController {
  constructor(
    private readonly webhookEndpointService: WebhookEndpointService,
    private readonly webhookDeliveryService: WebhookDeliveryService,
    private readonly notificationDispatcherService: NotificationDispatcherService,
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) private readonly options: ResolvedDeliveryOptions,
  ) {}

  @Get('event-types')
  listEventTypes(@Req() req: Request): WebhookEventTypeResponseDto[] {
    this.assertAdmin(req);

    return this.webhookEndpointService.listEventTypes();
  }

  @Get()
  async list(
    @Req() req: Request,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
    @Query('search') search?: string,
  ): Promise<WebhookEndpointResponseDto[]> {
    this.assertAdmin(req);

    return await this.webhookEndpointService.list(limit ?? 10, offset ?? 0, search);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: Request, @Body() dto: CreateWebhookEndpointDto): Promise<WebhookEndpointResponseDto> {
    this.assertAdmin(req);

    return await this.webhookEndpointService.create(dto);
  }

  @Get(':id')
  async get(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<WebhookEndpointResponseDto> {
    this.assertAdmin(req);

    return await this.webhookEndpointService.get(id);
  }

  @Put(':id')
  @Protected(WEBHOOK_ENDPOINT_VERSION, {
    current: (webhooks: WebhookEndpointsController, request) => webhooks.get(request, String(request.params['id'])),
  })
  async update(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateWebhookEndpointDto,
  ): Promise<WebhookEndpointResponseDto> {
    this.assertAdmin(req);

    return await this.webhookEndpointService.update(id, dto);
  }

  @Delete(':id')
  @Unprotected('Deletes the webhook whatever its settings are')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Req() req: Request, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
    this.assertAdmin(req);

    await this.webhookEndpointService.delete(id);
  }

  /** Returns the new signing secret once; the previous one keeps signing deliveries during the overlap window. */
  @Post(':id/rotate-secret')
  @Unprotected('Only replaces the secret, which nobody edits')
  @HttpCode(HttpStatus.OK)
  async rotateSecret(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RotateWebhookSigningSecretDto,
  ): Promise<WebhookEndpointResponseDto> {
    this.assertAdmin(req);

    return await this.webhookEndpointService.rotateSigningSecret(id, dto?.overlapHours);
  }

  @Post(':id/test')
  @Unprotected('Only sends a message')
  async test(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<WebhookDeliveryResponseDto> {
    this.assertAdmin(req);

    const endpoint = await this.webhookEndpointService.requireEnabledInScope(id);
    const sampleType = endpoint.subscribedEvents[0] ?? 'test.event';
    const envelope = this.notificationDispatcherService.buildEnvelope({
      type: sampleType,
      scopeKey: endpoint.scopeKey,
      clientId: endpoint.clientId ?? undefined,
      data: { message: 'Test webhook delivery from Forepath' },
    });

    return await this.webhookDeliveryService.sendTest(endpoint.id, endpoint.scopeKey, envelope);
  }

  @Get(':id/deliveries')
  async listDeliveries(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<PaginatedWebhookDeliveriesResponseDto> {
    this.assertAdmin(req);

    await this.webhookEndpointService.get(id);

    return await this.webhookDeliveryService.list(id, limit ?? 10, offset ?? 0);
  }

  private assertAdmin(req: Request): void {
    this.options.assertAdmin(req);
  }
}
