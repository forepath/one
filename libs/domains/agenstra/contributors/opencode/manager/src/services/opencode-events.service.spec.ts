import { asServerClient, fakeServerClient } from '../testing/opencode.testing';

import { OpenCodeEventsService } from './opencode-events.service';

const idle = (sessionID: string) => ({ type: 'session.idle', properties: { sessionID } });

function create(events: unknown[]) {
  const subscribe = jest.fn(async ({ signal }: { signal: AbortSignal }) => ({
    stream: (async function* () {
      yield* events;
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
    })(),
  }));

  return { subscribe, service: new OpenCodeEventsService(asServerClient(fakeServerClient({ event: { subscribe } }))) };
}

describe('OpenCodeEventsService', () => {
  it('gives each listener the events of its session, and taps all of them', async () => {
    const { service } = create([{ type: 'server.connected', properties: {} }, idle('other'), idle('mine')]);
    const tap = jest.fn();
    const abort = new AbortController();
    const seen: unknown[] = [];

    service.addTap(tap);

    for await (const event of service.subscribe('agent-1', 'container-1', 'mine', abort.signal)) {
      seen.push(event);
      abort.abort();
    }

    expect(seen).toEqual([idle('mine')]);
    expect(tap.mock.calls.map(([agentId, event]) => [agentId, event.type])).toEqual([
      ['agent-1', 'server.connected'],
      ['agent-1', 'session.idle'],
      ['agent-1', 'session.idle'],
    ]);
  });

  it('shares one stream per container and ends it with the last listener', async () => {
    const { service, subscribe } = create([]);
    const aborts = [new AbortController(), new AbortController()];
    const listening = aborts.map(async ({ signal }) => {
      for await (const _event of service.subscribe('agent-1', 'container-1', 's', signal)) {
        // nothing arrives
      }
    });

    await new Promise((resolve) => setImmediate(resolve));
    expect(subscribe).toHaveBeenCalledTimes(1);

    const { signal } = subscribe.mock.calls[0][0];

    aborts[0].abort();
    await listening[0];
    expect(signal.aborted).toBe(false);
    aborts[1].abort();
    await listening[1];
    expect(signal.aborted).toBe(true);
  });

  it('closes only the streams of the environment', async () => {
    const { service, subscribe } = create([]);
    const abort = new AbortController();
    const listening = ['agent-1', 'agent-2'].map(async (agentId) => {
      for await (const _event of service.subscribe(agentId, 'c', 's', abort.signal)) {
        // nothing arrives
      }
    });

    await new Promise((resolve) => setImmediate(resolve));
    service.closeForAgent('agent-1');
    expect(subscribe.mock.calls.map(([{ signal }]) => signal.aborted)).toEqual([true, false]);
    abort.abort();
    await Promise.all(listening);
  });
});
