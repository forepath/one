import { AGENT_DETAILS, AGENTS, type StoredAgent } from '@agenstra/agents-api';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AgentsVerificationService } from './agents-verification.service';
import { DockerService } from './docker.service';

describe('AgentsVerificationService', () => {
  let service: AgentsVerificationService;
  const agentDetails = { getDetails: jest.fn() };
  const agentsRepository = { getById: jest.fn() };
  const dockerService = { sendCommandToContainer: jest.fn() };
  const agent: StoredAgent = {
    id: 'a1',
    name: 'A',
    description: '',
    hashedPassword: 'x',
    containerId: 'c1',
    volumePath: '/v',
    agentType: 'opencode',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentsVerificationService,
        { provide: AGENT_DETAILS, useValue: agentDetails },
        { provide: AGENTS, useValue: agentsRepository },
        { provide: DockerService, useValue: dockerService },
      ],
    }).compile();

    service = module.get(AgentsVerificationService);
  });

  it('returns results with exit codes', async () => {
    agentDetails.getDetails.mockResolvedValue({});
    agentsRepository.getById.mockResolvedValue(agent);
    dockerService.sendCommandToContainer.mockResolvedValue('ok\n__EXIT:0\n');

    const res = await service.runVerifierCommands('a1', {
      commands: [{ cmd: 'echo ok' }],
      timeoutMs: 5000,
    });

    expect(res.results).toHaveLength(1);
    expect(res.results[0].exitCode).toBe(0);
  });

  describe('command timeout', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('clears the timeout once the command finishes', async () => {
      jest.useFakeTimers();
      agentDetails.getDetails.mockResolvedValue({});
      agentsRepository.getById.mockResolvedValue(agent);
      dockerService.sendCommandToContainer.mockResolvedValue('ok\n__EXIT:0\n');

      await service.runVerifierCommands('a1', {
        commands: [{ cmd: 'echo one' }, { cmd: 'echo two' }],
        timeoutMs: 5000,
      });

      expect(jest.getTimerCount()).toBe(0);
      expect(dockerService.sendCommandToContainer).toHaveBeenCalledWith('c1', expect.any(String), undefined, false, {
        timeoutMs: 10_000,
      });
    });

    it('still rejects a command that outlasts the timeout', async () => {
      jest.useFakeTimers();
      agentDetails.getDetails.mockResolvedValue({});
      agentsRepository.getById.mockResolvedValue(agent);
      dockerService.sendCommandToContainer.mockReturnValue(new Promise<string>(() => undefined));

      const pending = service.runVerifierCommands('a1', { commands: [{ cmd: 'sleep 10' }], timeoutMs: 5000 });
      const assertion = expect(pending).rejects.toThrow('Verifier command timed out');

      await jest.advanceTimersByTimeAsync(5000);
      await assertion;
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  it('rejects commands with shell metacharacters', async () => {
    agentDetails.getDetails.mockResolvedValue({});
    agentsRepository.getById.mockResolvedValue(agent);
    await expect(
      service.runVerifierCommands('a1', {
        commands: [{ cmd: 'echo bad; rm -rf /' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
