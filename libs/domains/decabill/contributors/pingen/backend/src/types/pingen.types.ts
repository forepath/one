export interface PingenAccount {
  clientId: string;
  clientSecret: string;
  organisationId: string;
  useStaging: boolean;
}

export interface PingenWebhookBody {
  data?: {
    type?: unknown;
    attributes?: { reason?: unknown };
    relationships?: Record<string, { data?: { id?: unknown; type?: unknown } } | undefined>;
  };
}
