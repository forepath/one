export class WebhookDeliveryResponseDto {
  id!: string;
  endpointId!: string;
  eventId!: string;
  eventType!: string;
  payload!: Record<string, unknown>;
  httpStatus?: number | null;
  responseBody?: string | null;
  success!: boolean;
  attempt!: number;
  errorMessage?: string | null;
  createdAt!: Date;
}
