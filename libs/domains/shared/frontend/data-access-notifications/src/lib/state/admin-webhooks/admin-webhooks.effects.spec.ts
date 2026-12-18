import { of, throwError } from 'rxjs';

import { WebhookEndpointsService } from '../../services/webhook-endpoints.service';
import {
  WebhookAuthType,
  WebhookHttpMethod,
  type WebhookEndpointResponseDto,
} from '../../types/webhook-endpoint.types';

import {
  rotateAdminWebhookSigningSecret,
  rotateAdminWebhookSigningSecretFailure,
  rotateAdminWebhookSigningSecretSuccess,
} from './admin-webhooks.actions';
import { rotateAdminWebhookSigningSecret$ } from './admin-webhooks.effects';

describe('AdminWebhooksEffects', () => {
  const mockEndpoint = (id: string): WebhookEndpointResponseDto => ({
    id,
    scopeKey: 'app',
    name: `Webhook ${id}`,
    url: 'https://example.com/hook',
    httpMethod: WebhookHttpMethod.POST,
    subscribedEvents: ['ticket.created'],
    enabled: true,
    authType: WebhookAuthType.NONE,
    hasAuthValue: false,
    consecutiveFailures: 0,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  });

  describe('rotateAdminWebhookSigningSecret$', () => {
    it('dispatches success with the rotated endpoint', (done) => {
      const endpoint = {
        ...mockEndpoint('endpoint-1'),
        signingSecret: 'new-secret',
        previousSigningSecretExpiresAt: '2024-01-02T00:00:00Z',
      };
      const svc = {
        rotateSigningSecret: jest.fn().mockReturnValue(of(endpoint)),
      } as unknown as WebhookEndpointsService;

      rotateAdminWebhookSigningSecret$(
        of(rotateAdminWebhookSigningSecret({ id: 'endpoint-1', dto: { overlapHours: 24 } })),
        svc,
      ).subscribe((result) => {
        expect(result).toEqual(rotateAdminWebhookSigningSecretSuccess({ endpoint }));
        expect(svc.rotateSigningSecret).toHaveBeenCalledWith('endpoint-1', { overlapHours: 24 });
        done();
      });
    });

    it('dispatches failure on error', (done) => {
      const svc = {
        rotateSigningSecret: jest.fn().mockReturnValue(throwError(() => new Error('denied'))),
      } as unknown as WebhookEndpointsService;

      rotateAdminWebhookSigningSecret$(
        of(rotateAdminWebhookSigningSecret({ id: 'endpoint-1', dto: {} })),
        svc,
      ).subscribe((result) => {
        expect(result).toEqual(rotateAdminWebhookSigningSecretFailure({ error: 'denied' }));
        done();
      });
    });
  });
});
