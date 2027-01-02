import type { WebhookDeliveryResponseDto } from './webhook-delivery-response.dto';

export class PaginatedWebhookDeliveriesResponseDto {
  items!: WebhookDeliveryResponseDto[];
  total!: number;
}
