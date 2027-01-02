import { WebhookAuthType } from '@forepath/notification-delivery-api';

import { createTestWebhook } from '../testing/webhooks.testing';

import { isWebhookFormValid, toWebhookForm, toWebhookInput } from './webhook-form.utils';

describe('webhook form', () => {
  const form = toWebhookForm(createTestWebhook({ clientId: 'c1' }));

  it('starts enabled and without a sign-in', () => {
    expect(toWebhookForm(null)).toMatchObject({ enabled: true, authType: WebhookAuthType.NONE, httpMethod: 'POST' });
  });

  it.each([
    ['a name', { name: ' ' }],
    ['a URL', { url: '' }],
    ['an event', { subscribedEvents: [] }],
    ['the name of the header', { authType: WebhookAuthType.CUSTOM_HEADER, authValue: 'x' }],
    ['a secret', { authType: WebhookAuthType.AUTHORIZATION }],
  ])('needs %s', (_, change) => {
    expect(isWebhookFormValid(form, false)).toBe(true);
    expect(isWebhookFormValid({ ...form, ...change }, false)).toBe(false);
  });

  it('may keep the stored secret', () => {
    const change = { ...form, authType: WebhookAuthType.QUERY_PARAM };

    expect(isWebhookFormValid(change, true)).toBe(true);
    expect(toWebhookInput(change, false)).not.toHaveProperty('authValue');
  });

  it('only sends what belongs to the sign-in, without blanks', () => {
    const change = { ...form, name: ' Shop ', authHeaderName: ' X-Key ', authValue: ' secret ' };

    expect(toWebhookInput(change, false)).toEqual({
      name: 'Shop',
      url: 'https://example.com/hook',
      httpMethod: 'POST',
      subscribedEvents: ['order.placed'],
      enabled: true,
      authType: 'none',
    });
    expect(toWebhookInput({ ...change, authType: WebhookAuthType.CUSTOM_HEADER }, false)).toMatchObject({
      authHeaderName: 'X-Key',
      authValue: 'secret',
    });
  });

  it('only knows workspaces where the application has them', () => {
    expect(toWebhookInput(form, true).clientId).toBe('c1');
    expect(toWebhookInput({ ...form, clientId: '' }, true).clientId).toBeNull();
    expect(toWebhookInput(form, false)).not.toHaveProperty('clientId');
  });
});
