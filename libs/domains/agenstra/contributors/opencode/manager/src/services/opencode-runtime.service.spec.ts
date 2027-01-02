import type { AgentResponseObject } from '@forepath/agenstra/backend/util-contributor-host';

import { asServerClient, type FakeServerClient, fakeServerClient } from '../testing/opencode.testing';

import { OpenCodeEventMapperService } from './opencode-event-mapper.service';
import type { OpenCodeEventsService } from './opencode-events.service';
import { OpenCodeInteractionsService } from './opencode-interactions.service';
import type { OpenCodePromptRootsService } from './opencode-prompt-roots.service';
import { OpenCodeRuntimeService } from './opencode-runtime.service';
import type { OpenCodeSessionsService } from './opencode-sessions.service';
import type { OpenCodeTurnStatusService } from './opencode-turn-status.service';

const chatId = '33333333-3333-4333-8333-333333333333';
const key = { agentId: 'agent-1', containerId: 'container-1', resumeSessionSuffix: `-chat-${chatId}` };

function createRuntime(server: FakeServerClient, events: unknown[] = []) {
  const sessions = {
    clearSession: jest.fn().mockResolvedValue(undefined),
    getOrCreateSessionId: jest.fn().mockResolvedValue('ses-1'),
  };
  const publish = jest.fn().mockResolvedValue(undefined);
  const begin = jest.fn(() => jest.fn());
  const interactions = new OpenCodeInteractionsService(asServerClient(server));
  const turnStatus = { captureAutomationTurnStatus: jest.fn().mockResolvedValue('complete') };
  const registerPromptRoot = jest.fn().mockResolvedValue(undefined);
  const subscribe = async function* (): AsyncGenerator<unknown> {
    yield* events;
  };
  const runtime = new OpenCodeRuntimeService(
    asServerClient(server),
    sessions as unknown as OpenCodeSessionsService,
    { subscribe } as unknown as OpenCodeEventsService,
    new OpenCodeEventMapperService({ publish }),
    interactions,
    { registerPromptRoot } as unknown as OpenCodePromptRootsService,
    turnStatus as unknown as OpenCodeTurnStatusService,
    { publish },
    { begin },
  );

  return { runtime, sessions, publish, begin, interactions, turnStatus, registerPromptRoot };
}

describe('OpenCodeRuntimeService active turns', () => {
  let running: number;
  let begin: jest.Mock;
  let runtime: OpenCodeRuntimeService;

  beforeEach(() => {
    running = 0;
    ({ runtime, begin } = createRuntime(fakeServerClient()));
    begin.mockImplementation(() => {
      running++;

      return () => running--;
    });
  });

  it('registers the turn of its session for the whole drain', async () => {
    const seen: unknown[] = [];

    jest.spyOn(runtime as any, 'drainTurn').mockImplementation(async function* () {
      seen.push(running);
      yield { type: 'result', result: 'ok' };
    });

    await runtime.sendMessage(key, 'hi');

    expect(seen).toEqual([1]);
    expect(begin).toHaveBeenCalledWith('agent-1', `-chat-${chatId}`);
    expect(running).toBe(0);
  });

  it('ends the turn when the drain fails', async () => {
    jest.spyOn(runtime as any, 'drainTurn').mockImplementation(async function* () {
      yield* [];
      throw new Error('prompt failed');
    });

    await expect(runtime.sendMessage({ ...key, resumeSessionSuffix: '-task-1' }, 'hi')).rejects.toThrow(
      'prompt failed',
    );
    expect(begin).toHaveBeenCalledWith('agent-1', '-task-1');
    expect(running).toBe(0);
  });

  it('runs prompts of one session one after another, other sessions in parallel', async () => {
    const order: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    jest.spyOn(runtime as any, 'drainTurn').mockImplementation(async function* (_key: unknown, message: unknown) {
      order.push(`start:${String(message)}`);

      if (message === 'first') {
        await firstBlocked;
      }

      order.push(`end:${String(message)}`);
      yield { type: 'result', result: String(message) };
    });

    const first = runtime.sendMessage(key, 'first');
    const second = runtime.sendMessage(key, 'second');
    const other = runtime.sendMessage({ ...key, resumeSessionSuffix: '-task-1' }, 'other');

    await other;
    await new Promise((resolve) => setImmediate(resolve));

    expect(order).toEqual(['start:first', 'start:other', 'end:other']);

    releaseFirst();
    await Promise.all([first, second]);

    expect(order).toEqual(['start:first', 'start:other', 'end:other', 'end:first', 'start:second', 'end:second']);
  });
});

describe('OpenCodeRuntimeService automation sessions', () => {
  const stop = new Error('stop after the session was resolved');
  let sessions: ReturnType<typeof createRuntime>['sessions'];
  let runtime: OpenCodeRuntimeService;

  beforeEach(() => {
    const server = fakeServerClient();

    server.getClient.mockRejectedValue(stop);
    ({ runtime, sessions } = createRuntime(server));
  });

  async function startTurn(resumeSessionSuffix: string, options: { continue?: boolean }): Promise<void> {
    const drain = (runtime as any).drainTurn(
      { agentId: 'agent-1', containerId: 'container-1', resumeSessionSuffix },
      'prompt',
      options,
    ) as AsyncIterator<unknown>;

    await expect(drain.next()).rejects.toBe(stop);
  }

  it('starts every ticket automation run in a fresh session', async () => {
    await startTurn('-ticket-auto-loop', { continue: false });

    expect(sessions.clearSession).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: 'agent-1', resumeSessionSuffix: '-ticket-auto-loop' }),
    );
    expect(sessions.clearSession.mock.invocationCallOrder[0]).toBeLessThan(
      sessions.getOrCreateSessionId.mock.invocationCallOrder[0],
    );
  });

  it('continues the run session on later turns', async () => {
    await startTurn('-ticket-auto-loop', { continue: true });

    expect(sessions.clearSession).not.toHaveBeenCalled();
  });

  it('keeps task and chat sessions (their history is intended)', async () => {
    await startTurn('-task-11111111-1111-4111-8111-111111111111', { continue: false });
    await startTurn('-chat-22222222-2222-4222-8222-222222222222', { continue: false });

    expect(sessions.clearSession).not.toHaveBeenCalled();
  });
});

describe('OpenCodeRuntimeService turns', () => {
  const idle = { type: 'session.idle', properties: { sessionID: 'ses-1' } };
  const text = {
    type: 'message.part.updated',
    properties: { part: { id: 'p1', sessionID: 'ses-1', messageID: 'm1', type: 'text', text: 'hi' }, delta: 'hi' },
  };
  const permission = (type: string) => ({
    type: 'permission.asked',
    properties: { id: `p-${type}`, sessionID: 'ses-1', permission: type },
  });

  async function run(suffix: string, events: unknown[], promptResult: unknown = {}) {
    const reply = jest.fn().mockResolvedValue({});
    const promptAsync = jest.fn().mockResolvedValue(promptResult);
    const server = fakeServerClient({
      session: { promptAsync },
      postSessionIdPermissionsPermissionId: reply,
    });
    const created = createRuntime(server, events);
    const seen: AgentResponseObject[] = [];
    const turn = async (): Promise<void> => {
      for await (const event of created.runtime.streamChatEvents({ ...key, resumeSessionSuffix: suffix }, 'do it', {
        model: 'openai/gpt-5',
      })) {
        seen.push(event);
      }
    };

    return { ...created, server, reply, promptAsync, seen, turn };
  }

  it('sends the prompt with its model and ends with the result', async () => {
    const { turn, seen, promptAsync, registerPromptRoot, publish } = await run('-chat-1', [text, idle]);

    await turn();

    expect(promptAsync).toHaveBeenCalledWith({
      path: { id: 'ses-1' },
      body: { parts: [{ type: 'text', text: 'do it' }], model: { providerID: 'openai', modelID: 'gpt-5' } },
    });
    expect(registerPromptRoot).toHaveBeenCalledWith(expect.anything(), 'agent-1', 'ses-1', 'do it');
    expect(seen.map(({ type }) => type)).toEqual(['delta', 'result']);
    expect(publish).toHaveBeenLastCalledWith('agent-1', expect.objectContaining({ type: 'result', result: 'hi' }));
  });

  it('asks users, answers itself in automations and refuses changes in plans', async () => {
    const chat = await run('-chat-1', [permission('bash'), idle]);

    await chat.turn();
    expect(chat.seen).toEqual([expect.objectContaining({ type: 'question', questionId: 'p-bash' })]);
    expect(chat.reply).not.toHaveBeenCalled();

    const automation = await run('-ticket-auto-loop', [permission('bash'), idle]);

    await automation.turn();
    expect(automation.reply).toHaveBeenCalledWith(expect.objectContaining({ body: { response: 'always' } }));
    expect(automation.promptAsync.mock.calls[0][0].body.agent).toBe('agenstra-automation');

    const plan = await run('-plan-11111111-2222-4333-8444-555555555555', [
      permission('bash'),
      permission('read'),
      idle,
    ]);

    await plan.turn();
    expect(plan.reply.mock.calls.map(([{ path, body }]) => [path.permissionID, body.response])).toEqual([
      ['p-bash', 'reject'],
      ['p-read', 'always'],
    ]);
  });

  it('asks for the status when an automation turn did not report one', async () => {
    const { turn, seen, turnStatus } = await run('-ticket-auto-loop', [text, idle]);

    await turn();

    expect(turnStatus.captureAutomationTurnStatus).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toEqual(expect.objectContaining({ type: 'result', automationTurnStatus: 'complete' }));
  });

  it('forgets session and connection when the prompt is refused', async () => {
    const { turn, sessions, server } = await run('-chat-1', [], { error: { message: 'no model' } });

    await expect(turn()).rejects.toThrow('OpenCode prompt failed: no model');
    expect(sessions.clearSession).toHaveBeenCalled();
    expect(server.invalidate).toHaveBeenCalledWith('agent-1');
  });
});
