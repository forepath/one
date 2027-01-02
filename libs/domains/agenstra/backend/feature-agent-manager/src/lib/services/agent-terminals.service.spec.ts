import { type AgentAssistantsApi } from '@forepath/agenstra/backend/util-contributor-host';
import { NotFoundException } from '@nestjs/common';

import { AgentTerminalsService } from './agent-terminals.service';

describe('AgentTerminalsService', () => {
  const callbacks = { onOutput: jest.fn(), onClosed: jest.fn() };
  const createTerminals = () => ({
    open: jest.fn().mockResolvedValue(undefined),
    write: jest.fn().mockResolvedValue(undefined),
    resize: jest.fn().mockResolvedValue(undefined),
    close: jest.fn().mockResolvedValue(undefined),
  });
  let terminals: ReturnType<typeof createTerminals>;
  let getAssistant: jest.Mock;
  let service: AgentTerminalsService;
  const open = (sessionId: string) => service.open('a1', 'c1', sessionId, {}, callbacks);

  beforeEach(() => {
    jest.clearAllMocks();
    terminals = createTerminals();
    getAssistant = jest.fn().mockResolvedValue({ terminals });
    service = new AgentTerminalsService({ getAssistant } as unknown as AgentAssistantsApi);
  });

  it('sends input to the assistant that has opened the session', async () => {
    await open('s1');
    await service.write('s1', 'ls');
    await service.resize('s1', 80, 24);
    await service.close('s1');

    expect(terminals.open).toHaveBeenCalledWith('a1', 'c1', 's1', {}, expect.anything());
    expect(terminals.write).toHaveBeenCalledWith('s1', 'ls');
    expect(terminals.resize).toHaveBeenCalledWith('s1', 80, 24);
    expect(terminals.close).toHaveBeenCalledWith('s1');
    await expect(service.write('s1', 'ls')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('forgets sessions that end or that could not be opened', async () => {
    await open('s1');
    terminals.open.mock.calls[0][4].onClosed();
    expect(callbacks.onClosed).toHaveBeenCalledTimes(1);
    await expect(service.resize('s1', 1, 1)).rejects.toThrow("Terminal session 's1' not found");

    terminals.open.mockRejectedValueOnce(new Error('refused'));
    await expect(open('s2')).rejects.toThrow('refused');
    await expect(service.close('s2')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps an open session when the same name is opened again', async () => {
    await open('s1');
    terminals.open.mockRejectedValueOnce(new Error('already exists'));
    await expect(open('s1')).rejects.toThrow('already exists');
    await expect(service.write('s1', 'ls')).resolves.toBeUndefined();
  });

  it('never gives a session to another assistant', async () => {
    await open('s1');
    getAssistant.mockResolvedValue({ terminals: createTerminals() });
    await expect(open('s1')).rejects.toThrow('belongs to another environment');
  });

  it('needs an assistant with terminals', async () => {
    getAssistant.mockResolvedValue({});
    await expect(open('s1')).rejects.toThrow('has no terminals');
  });

  it('closes all sessions, whatever happens to single ones', async () => {
    await open('s1');
    await open('s2');
    terminals.close.mockRejectedValueOnce(new Error('broken'));

    await expect(service.closeAll(['s1', 'unknown', 's2'])).resolves.toBeUndefined();
    expect(terminals.close.mock.calls).toEqual([['s1'], ['s2']]);
  });
});
