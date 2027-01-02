import type { EmailAttachmentRef } from '@forepath/notification-delivery-api';

export interface WebhookDeliverJobPayload {
  endpointId: string;
  eventId: string;
  eventType: string;
  scopeKey: string;
  clientId?: string;
  envelope: NotificationEventEnvelope;
  attempt: number;
  maxAttempts?: number;
}

export interface WebhookDeliverOptions {
  throwOnFailure?: boolean;
  trackConsecutiveFailures?: boolean;
}

export interface EmailDeliverJobPayload {
  eventId: string;
  eventType: string;
  scopeKey: string;
  to: string;
  /** Carbon-copy recipients (deduplicated, never containing `to`). */
  cc?: string[];
  templateKey: string;
  /** Non-sensitive template fields only (secrets live in encryptedTemplateSecrets). */
  templateContext: Record<string, unknown>;
  /** AES-256-GCM sealed sensitive template fields (OTP/reset codes). */
  encryptedTemplateSecrets?: string;
  attachments?: EmailAttachmentRef[];
  /** Output language of the email (resolved at publish time); the module default language applies when absent. */
  language?: string;
  attempt: number;
  maxAttempts?: number;
}

export interface NotificationEventEnvelope {
  id: string;
  object: 'event';
  type: string;
  created: string;
  api_version: string;
  application: string;
  tenant_id?: string | null;
  client_id?: string | null;
  data: {
    object: Record<string, unknown>;
  };
}
