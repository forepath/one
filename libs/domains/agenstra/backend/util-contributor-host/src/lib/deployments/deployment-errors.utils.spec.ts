import { BadGatewayException, BadRequestException, NotFoundException } from '@nestjs/common';

import {
  deploymentProviderHttpError,
  extractDeploymentProviderErrorMessage,
  sanitizeDeploymentProviderMessage,
} from './deployment-errors.utils';

const ctx = { providerLabel: 'GitHub', action: 'list repositories', secrets: ['super-secret-token'] };

describe('deployment-errors.utils', () => {
  it('sanitizes secrets, tokens and credentials from messages', () => {
    const msg = sanitizeDeploymentProviderMessage(
      'bad super-secret-token Bearer abcdefghijklmnop ghp_abcdefghijklmnopqrst https://u:p@host/x',
      ['super-secret-token'],
    );

    expect(msg).not.toContain('super-secret-token');
    expect(msg).not.toContain('abcdefghijklmnop');
    expect(msg).not.toContain('ghp_');
    expect(msg).not.toContain('u:p@');
    expect(sanitizeDeploymentProviderMessage('x'.repeat(1000), [], 50)).toHaveLength(50);
  });

  it('extracts provider error messages', () => {
    expect(extractDeploymentProviderErrorMessage('{"message":"Bad","errors":[{"message":"x"}]}')).toBe('Bad; x');
    expect(extractDeploymentProviderErrorMessage('<html>oops</html>')).toBe('');
    expect(extractDeploymentProviderErrorMessage('plain internal response')).toBe('');
  });

  it('maps HTTP statuses to Nest exceptions without secrets', () => {
    expect(deploymentProviderHttpError(404, '', ctx)).toBeInstanceOf(NotFoundException);
    expect(deploymentProviderHttpError(422, '{"message":"nope"}', ctx)).toBeInstanceOf(BadRequestException);
    const unauthorized = deploymentProviderHttpError(401, '{"message":"super-secret-token invalid"}', ctx);

    expect(unauthorized).toBeInstanceOf(BadGatewayException);
    expect(unauthorized.message).not.toContain('super-secret-token');
    expect(deploymentProviderHttpError(500, '{"message":"super-secret-token"}', ctx).message).not.toContain(
      'super-secret-token',
    );
  });
});
