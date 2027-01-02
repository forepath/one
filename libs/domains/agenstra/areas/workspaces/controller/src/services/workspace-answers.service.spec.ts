import { type ClientEntity, UserRole } from '@forepath/identity/backend';

import { API_KEY_CLIENT, useSignInWithAccounts, WorkspaceServicesFixture } from '../testing/workspace-services.testing';

describe('WorkspaceAnswersService', () => {
  let fixture: WorkspaceServicesFixture;

  useSignInWithAccounts(process.env);

  beforeEach(() => {
    jest.clearAllMocks();
    fixture = new WorkspaceServicesFixture();
  });

  describe('sharedManagerWorkspaceCount', () => {
    it('counts other workspaces on the same agent-manager for administrative viewers', async () => {
      fixture.repository.listPage.mockResolvedValue([API_KEY_CLIENT]);
      fixture.repository.listEndpoints.mockResolvedValueOnce([
        { id: API_KEY_CLIENT.id, endpoint: API_KEY_CLIENT.endpoint },
        { id: 'other-1', endpoint: 'HTTPS://example.com/api/' },
        { id: 'other-2', endpoint: 'https://another.example.com' },
      ]);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const [dto] = await fixture.findAll(10, 0, undefined, undefined, true);

      expect(dto.sharedManagerWorkspaceCount).toBe(1);
    });

    it('omits the count for regular users', async () => {
      const ownClient: ClientEntity = { ...API_KEY_CLIENT, userId: 'user-1' };

      fixture.repository.listPage.mockResolvedValue([ownClient]);
      fixture.repository.findById.mockResolvedValue(ownClient);
      fixture.members.findByUserId.mockResolvedValue([]);
      fixture.members.findUserClientAccess.mockResolvedValue(null);
      fixture.host.getConfiguration.mockResolvedValue(undefined);
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const [dto] = await fixture.findAll(10, 0, 'user-1', UserRole.USER, false);

      expect(dto.sharedManagerWorkspaceCount).toBeUndefined();
      expect(fixture.repository.listEndpoints).not.toHaveBeenCalled();
    });
  });

  describe('mapToResponseDto', () => {
    it('should exclude apiKey from response and set isAutoProvisioned correctly', async () => {
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: true });

      const result = await fixture.answers.describe(API_KEY_CLIENT, { isApiKeyAuth: false });

      expect(result).not.toHaveProperty('apiKey');
      expect(result.id).toBe(API_KEY_CLIENT.id);
      expect(result.name).toBe(API_KEY_CLIENT.name);
      expect(result.description).toBe(API_KEY_CLIENT.description);
      expect(result.endpoint).toBe(API_KEY_CLIENT.endpoint);
      expect(result.authenticationType).toBe(API_KEY_CLIENT.authenticationType);
      expect(result.isAutoProvisioned).toBe(true);
      expect(result.createdAt).toBe(API_KEY_CLIENT.createdAt);
      expect(result.updatedAt).toBe(API_KEY_CLIENT.updatedAt);
      expect(fixture.hooks.describeWorkspace).toHaveBeenCalledWith(API_KEY_CLIENT.id);
    });

    it('should set isAutoProvisioned to false when no provisioning reference exists', async () => {
      fixture.hooks.describeWorkspace.mockResolvedValue({ isAutoProvisioned: false });

      const result = await fixture.answers.describe(API_KEY_CLIENT, { isApiKeyAuth: false });

      expect(result.isAutoProvisioned).toBe(false);
      expect(fixture.hooks.describeWorkspace).toHaveBeenCalledWith(API_KEY_CLIENT.id);
    });
  });

  it('adds the isolation of the computer, and shows the workspace without it when that fails', async () => {
    const isolation = { supported: true };

    fixture.host.getConfiguration.mockResolvedValue({ agentTypes: [] });
    fixture.isolation.summarize.mockResolvedValueOnce(isolation).mockRejectedValueOnce(new Error('database'));

    const [known, unknown] = await fixture.answers.describeWithHost([API_KEY_CLIENT, API_KEY_CLIENT], {
      isApiKeyAuth: true,
    });

    expect(known).toMatchObject({ isolation, config: { agentTypes: [] } });
    expect(unknown).not.toHaveProperty('isolation');
  });

  it('gives out a version that changes with every field of the form, but says nothing about secrets', async () => {
    const readVersion = async (changes: object): Promise<string> =>
      (await fixture.answers.describe({ ...API_KEY_CLIENT, ...changes }, { isApiKeyAuth: true })).version;
    const version = await readVersion({});

    await expect(readVersion({ updatedAt: new Date() })).resolves.toBe(version);
    await expect(readVersion({ name: 'Other' })).resolves.not.toBe(version);
    await expect(readVersion({ apiKey: 'other' })).resolves.not.toBe(version);
    expect(version).not.toContain('test-api-key');
  });
});
