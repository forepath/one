import { CART_SECRET_PLACEHOLDER } from '@forepath/decabill/frontend/data-access-billing-console';

import { createDefaultIntegratedOrderConfig } from '../plan-order-configurator/plan-order-requested-config.util';

import {
  collectSecretPlaceholderPaths,
  integratedOrderFormFromRequestedConfig,
  restoreSecretPlaceholders,
  stripSecretPlaceholders,
} from './cart-plan-prefill.util';

describe('cart plan prefill', () => {
  const stored = {
    service: 'agenstra-controller',
    authenticationMethod: 'api-key',
    staticApiKey: CART_SECRET_PLACEHOLDER,
    smtp: { host: 'smtp.example.com', port: 587, user: 'mailer', password: CART_SECRET_PLACEHOLDER, from: 'a@b.c' },
    git: { setupMode: 'clone', repositoryUrl: 'https://git.example.com/r.git', token: CART_SECRET_PLACEHOLDER },
    region: 'fsn1',
  };

  it('finds the paths of masked secrets', () => {
    expect(collectSecretPlaceholderPaths(stored)).toEqual(['staticApiKey', 'smtp.password', 'git.token']);
  });

  it('shows masked secrets as empty fields', () => {
    const stripped = stripSecretPlaceholders(stored);

    expect(stripped.staticApiKey).toBe('');
    expect(stripped.smtp.password).toBe('');
    expect(stripped.smtp.host).toBe('smtp.example.com');
  });

  it('sends the placeholder back for secrets left empty, only inside sections that are sent', () => {
    const request: Record<string, unknown> = {
      staticApiKey: '',
      smtp: { host: 'smtp.example.com', password: 'new-secret' },
    };

    restoreSecretPlaceholders(request, ['staticApiKey', 'smtp.password', 'git.token']);

    expect(request).toEqual({
      staticApiKey: CART_SECRET_PLACEHOLDER,
      smtp: { host: 'smtp.example.com', password: 'new-secret' },
    });
  });

  it('prefills the integrated stack form', () => {
    const form = integratedOrderFormFromRequestedConfig(
      createDefaultIntegratedOrderConfig(),
      stripSecretPlaceholders(stored),
    );

    expect(form.authenticationMethod).toBe('api-key');
    expect(form.smtp).toEqual({ host: 'smtp.example.com', port: 587, user: 'mailer', password: '', from: 'a@b.c' });
    expect(form.git.repositoryUrl).toBe('https://git.example.com/r.git');
    expect(form.git.token).toBe('');
    expect(form.hetznerApiToken).toBe('');
  });
});
