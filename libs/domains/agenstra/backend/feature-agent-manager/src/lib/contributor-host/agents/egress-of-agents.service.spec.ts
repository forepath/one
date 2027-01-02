import { EgressOfAgentsService } from './egress-of-agents.service';

describe('EgressOfAgentsService', () => {
  const enforced = { mode: 'enforce', allowHosts: [{ value: 'github.com', source: 'global' }] };
  const agent = { id: 'agent-1', egressGuardContainerId: null };
  const egress = {
    isEnabled: jest.fn(),
    provisionGuardForNewAgent: jest.fn(),
    removeGuardContainer: jest.fn(),
    buildProxyEnv: jest.fn(),
    beforeAgentStart: jest.fn(),
    beforeAgentRestart: jest.fn(),
    afterAgentStop: jest.fn(),
    afterAgentRemove: jest.fn(),
    describe: jest.fn(),
    applyPolicyForAgent: jest.fn(),
  };
  const service = new EgressOfAgentsService(egress as never);
  const prepare = (egressPolicy?: Record<string, unknown>) =>
    service.prepareContainer({ id: 'agent-1', request: { name: 'Guarded', egressPolicy } });

  beforeEach(() => {
    jest.resetAllMocks();
    egress.isEnabled.mockReturnValue(true);
    egress.provisionGuardForNewAgent.mockResolvedValue({ guardId: 'guard-1', revision: 'rev-1' });
    egress.buildProxyEnv.mockReturnValue({ HTTPS_PROXY: 'http://127.0.0.1:3128', no_proxy: undefined });
  });

  describe('a new environment', () => {
    it('gets a guard with its network and the variables that lead to it', async () => {
      const part = await prepare(enforced);

      expect(egress.provisionGuardForNewAgent).toHaveBeenCalledWith(
        'agent-1',
        expect.objectContaining({ mode: 'enforce' }),
        null,
      );
      expect(part).toMatchObject({
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
      });
      expect(part.environment).toEqual({ HTTPS_PROXY: 'http://127.0.0.1:3128' });
      expect(part.environment).not.toHaveProperty('no_proxy');
      expect(part.getRecord?.()).toEqual({
        egressPolicy: expect.objectContaining({ mode: 'enforce' }),
        egressStatus: 'active',
        egressGuardContainerId: 'guard-1',
        egressPolicyRevision: 'rev-1',
        egressAppliedAt: expect.any(Date),
      });

      await part.undo?.();
      expect(egress.removeGuardContainer).toHaveBeenCalledWith('guard-1');
    });

    it('cannot be created without the guard that its policy asks for', async () => {
      egress.provisionGuardForNewAgent.mockRejectedValue(new Error('no image'));
      await expect(prepare(enforced)).rejects.toThrow('no image');

      egress.isEnabled.mockReturnValue(false);
      await expect(prepare(enforced)).rejects.toThrow(/egress guard sidecars are disabled/);
    });

    it('needs no guard for a policy that is switched off', async () => {
      const part = await prepare({ ...enforced, mode: 'off' });

      expect(egress.provisionGuardForNewAgent).not.toHaveBeenCalled();
      expect(part.sharedNetworkContainerId).toBeUndefined();
      expect(part.getRecord?.()).toEqual({
        egressPolicy: expect.objectContaining({ mode: 'off' }),
        egressStatus: 'inactive',
      });
    });

    it('needs nothing without a policy', async () => {
      await expect(prepare()).resolves.toEqual({});
    });
  });

  it.each([
    ['beforeStart', 'beforeAgentStart'],
    ['beforeRestart', 'beforeAgentRestart'],
    ['afterStop', 'afterAgentStop'],
    ['containerRemoved', 'afterAgentRemove'],
  ] as const)('takes care of the guard in %s and lets errors through', async (step, method) => {
    await service[step](agent as never);
    expect(egress[method]).toHaveBeenCalledWith(agent);

    egress[method].mockRejectedValue(new Error('guard failed'));
    await expect(service[step](agent as never)).rejects.toThrow('guard failed');
  });

  it('names the container of the guard', () => {
    expect(service.listSidecars({ ...agent, egressGuardContainerId: 'guard-1' } as never)).toEqual([
      { containerId: 'guard-1', name: 'agenstra-egress-agent-1' },
    ]);
    expect(service.listSidecars(agent as never)).toEqual([]);
  });

  it('describes the state of the guard', async () => {
    egress.describe.mockResolvedValue({ status: 'active', mode: 'enforce' });

    await expect(service.describe(agent as never)).resolves.toEqual({ egress: { status: 'active', mode: 'enforce' } });
  });

  describe('a policy', () => {
    const secrets = { HTTPS_PROXY: 'http://corp-proxy:8080' };
    const proxyEnv = { HTTPS_PROXY: 'http://127.0.0.1:3128' };

    it('can ask for a container in the network of the guard', async () => {
      egress.applyPolicyForAgent.mockResolvedValue({ ok: true, proxyEnv, joinGuardId: 'guard-1' });

      await expect(service.applyPolicy({ agent: agent as never, egress: enforced, secrets })).resolves.toEqual({
        environment: proxyEnv,
        sharedNetworkContainerId: 'guard-1',
        capDrop: ['NET_ADMIN', 'NET_RAW'],
      });
      expect(egress.applyPolicyForAgent).toHaveBeenCalledWith(
        'agent-1',
        expect.objectContaining({ mode: 'enforce', allowHosts: [{ value: 'github.com', source: 'global' }] }),
        secrets,
      );
    });

    it('stays when an older controller sends none', async () => {
      await expect(service.applyPolicy({ agent: agent as never, secrets })).resolves.toEqual({});
      expect(egress.applyPolicyForAgent).not.toHaveBeenCalled();
    });

    it('is applied again for an existing guard, which may get another proxy behind it', async () => {
      egress.applyPolicyForAgent.mockResolvedValue({ ok: true, proxyEnv: {} });

      await service.applyPolicy({ agent: { ...agent, egressGuardContainerId: 'guard-1' } as never, secrets });

      expect(egress.applyPolicyForAgent).toHaveBeenCalledWith('agent-1', undefined, secrets);
    });

    it('says why it is not in force', async () => {
      egress.applyPolicyForAgent.mockResolvedValue({ ok: false, error: 'squid configuration rejected', proxyEnv: {} });

      await expect(service.applyPolicy({ agent: agent as never, egress: enforced, secrets })).resolves.toEqual({
        environment: {},
        problem: 'Egress policy not applied: squid configuration rejected',
      });
    });
  });
});
