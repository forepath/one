import { initialAdminWebhooksState, type AdminWebhooksState } from './admin-webhooks.reducer';
import {
  selectAdminWebhookLastCreatedSigningSecret,
  selectAdminWebhookLastRotatedSigningSecret,
  selectAdminWebhookRotateError,
  selectAdminWebhooksError,
  selectAdminWebhooksRotating,
  selectAdminWebhooksSaving,
  selectAdminWebhooksTesting,
} from './admin-webhooks.selectors';

describe('adminWebhooksSelectors', () => {
  const state: AdminWebhooksState = {
    ...initialAdminWebhooksState,
    saving: true,
    testing: true,
    error: 'failed',
    lastCreatedSigningSecret: 'secret',
    rotating: true,
    rotateError: 'rotate failed',
    lastRotatedSigningSecret: {
      endpointId: '11111111-1111-1111-1111-111111111111',
      signingSecret: 'rotated',
      previousSigningSecretExpiresAt: null,
    },
  };

  it('selectAdminWebhooksSaving returns saving flag', () => {
    expect(selectAdminWebhooksSaving.projector(state)).toBe(true);
  });

  it('selectAdminWebhooksTesting returns testing flag', () => {
    expect(selectAdminWebhooksTesting.projector(state)).toBe(true);
  });

  it('selectAdminWebhooksError returns error', () => {
    expect(selectAdminWebhooksError.projector(state)).toBe('failed');
  });

  it('selectAdminWebhookLastCreatedSigningSecret returns secret', () => {
    expect(selectAdminWebhookLastCreatedSigningSecret.projector(state)).toBe('secret');
  });

  it('selects the rotation state', () => {
    expect(selectAdminWebhooksRotating.projector(state)).toBe(true);
    expect(selectAdminWebhookRotateError.projector(state)).toBe('rotate failed');
    expect(selectAdminWebhookLastRotatedSigningSecret.projector(state)).toEqual(state.lastRotatedSigningSecret);
  });

  it('matches initial state defaults', () => {
    expect(selectAdminWebhooksSaving.projector(initialAdminWebhooksState)).toBe(false);
    expect(selectAdminWebhooksTesting.projector(initialAdminWebhooksState)).toBe(false);
    expect(selectAdminWebhooksError.projector(initialAdminWebhooksState)).toBeNull();
    expect(selectAdminWebhookLastCreatedSigningSecret.projector(initialAdminWebhooksState)).toBeNull();
    expect(selectAdminWebhooksRotating.projector(initialAdminWebhooksState)).toBe(false);
    expect(selectAdminWebhookLastRotatedSigningSecret.projector(initialAdminWebhooksState)).toBeNull();
  });
});
