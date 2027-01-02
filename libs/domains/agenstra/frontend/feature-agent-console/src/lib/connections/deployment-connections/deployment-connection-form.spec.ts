import type { DeploymentConnectionSummary } from '@forepath/agenstra/shared/util-opencode-config';

import {
  deploymentConnectionCreateDto,
  deploymentConnectionFormError,
  deploymentConnectionFormFrom,
  deploymentConnectionUpdateDto,
  emptyDeploymentConnectionForm,
  isValidDeploymentBaseUrl,
  type DeploymentConnectionFormProvider,
  uninstalledDeploymentProvider,
} from './deployment-connection-form';

function summary(overrides: Partial<DeploymentConnectionSummary> = {}): DeploymentConnectionSummary {
  return {
    id: 'k1',
    label: 'GitHub',
    provider: 'github',
    baseUrl: null,
    authType: 'app',
    appId: '1',
    installationId: '2',
    username: null,
    workspaceAccess: 'all',
    allowedClientIds: [],
    lastTestStatus: 'untested',
    lastTestMessage: null,
    lastTestedAt: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  };
}

const GITHUB: DeploymentConnectionFormProvider = {
  key: 'github',
  authTypes: ['app', 'token'],
  requiresBaseUrl: false,
  requiresUsername: false,
};
const GITLAB: DeploymentConnectionFormProvider = {
  key: 'gitlab',
  authTypes: ['token'],
  requiresBaseUrl: false,
  requiresUsername: false,
};
const JENKINS: DeploymentConnectionFormProvider = {
  key: 'jenkins',
  authTypes: ['token'],
  requiresBaseUrl: true,
  requiresUsername: true,
};

describe('deployment connection form', () => {
  it('defaults the auth type per provider', () => {
    expect(emptyDeploymentConnectionForm(GITHUB).authType).toBe('app');
    expect(emptyDeploymentConnectionForm(GITLAB).authType).toBe('token');
    expect(emptyDeploymentConnectionForm(JENKINS).authType).toBe('token');
  });

  it('validates base URLs like the controller', () => {
    expect(isValidDeploymentBaseUrl('https://ghe.example.com/api/v3')).toBe(true);
    expect(isValidDeploymentBaseUrl('ftp://example.com')).toBe(false);
    expect(isValidDeploymentBaseUrl('https://user:pw@example.com')).toBe(false);
    expect(isValidDeploymentBaseUrl('https://example.com/?a=1')).toBe(false);
    expect(isValidDeploymentBaseUrl('https://example.com/#x')).toBe(false);
    expect(isValidDeploymentBaseUrl('example.com')).toBe(false);
  });

  it('requires the credentials of the chosen auth type on create', () => {
    const github = { ...emptyDeploymentConnectionForm(GITHUB), label: 'GitHub' };

    expect(deploymentConnectionFormError(github, null, GITHUB)).toBe('appId');
    expect(deploymentConnectionFormError({ ...github, appId: '1', installationId: '2' }, null, GITHUB)).toBe(
      'privateKey',
    );
    expect(
      deploymentConnectionFormError({ ...github, appId: '1', installationId: '2', privateKey: 'PEM' }, null, GITHUB),
    ).toBeNull();

    const jenkins = { ...emptyDeploymentConnectionForm(JENKINS), label: 'CI', token: 't' };

    expect(deploymentConnectionFormError(jenkins, null, JENKINS)).toBe('baseUrl');
    expect(deploymentConnectionFormError({ ...jenkins, baseUrl: 'https://ci.example.com' }, null, JENKINS)).toBe(
      'username',
    );
    expect(
      deploymentConnectionFormError({ ...jenkins, baseUrl: 'https://ci.example.com', username: 'bot' }, null, JENKINS),
    ).toBeNull();
    expect(
      deploymentConnectionFormError(
        { ...emptyDeploymentConnectionForm(GITLAB), label: 'GL', token: 't', workspaceAccess: 'selected' },
        null,
        GITLAB,
      ),
    ).toBe('workspaces');
  });

  it('keeps stored secrets on edit unless the auth type changes', () => {
    const existing = summary();
    const form = deploymentConnectionFormFrom(existing);

    expect(form.privateKey).toBe('');
    expect(deploymentConnectionFormError(form, existing, GITHUB)).toBeNull();
    expect(deploymentConnectionFormError({ ...form, authType: 'token' }, existing, GITHUB)).toBe('token');
    expect(deploymentConnectionUpdateDto(form, GITHUB)).toEqual({
      label: 'GitHub',
      baseUrl: null,
      authType: 'app',
      appId: '1',
      installationId: '2',
      workspaceAccess: 'all',
      allowedClientIds: [],
    });
  });

  it('sends only the fields of the chosen auth type', () => {
    expect(
      deploymentConnectionCreateDto(
        {
          ...emptyDeploymentConnectionForm(JENKINS),
          label: ' CI ',
          baseUrl: 'https://ci.example.com',
          token: 'secret',
          username: 'bot',
          appId: 'ignored',
          workspaceAccess: 'selected',
          allowedClientIds: ['c1'],
        },
        JENKINS,
      ),
    ).toEqual({
      label: 'CI',
      provider: 'jenkins',
      baseUrl: 'https://ci.example.com',
      authType: 'token',
      token: 'secret',
      username: 'bot',
      workspaceAccess: 'selected',
      allowedClientIds: ['c1'],
    });
  });

  it('keeps a stored connection as it is when its provider is no longer installed', () => {
    const existing = summary({ provider: 'bitbucket', authType: 'token' });
    const provider = uninstalledDeploymentProvider(existing);

    expect(provider).toEqual({
      key: 'bitbucket',
      authTypes: ['token'],
      requiresBaseUrl: false,
      requiresUsername: false,
    });
    expect(deploymentConnectionFormError(deploymentConnectionFormFrom(existing), existing, provider)).toBeNull();
    expect(uninstalledDeploymentProvider(null)).toMatchObject({ key: '', authTypes: ['token'] });
  });
});
