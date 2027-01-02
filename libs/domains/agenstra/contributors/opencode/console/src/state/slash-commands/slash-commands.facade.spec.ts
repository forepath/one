import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of, throwError } from 'rxjs';

import { OpencodeConfigurationService } from '../../services/opencode-configuration.service';

import { SlashCommandsFacade } from './slash-commands.facade';

describe('SlashCommandsFacade', () => {
  const service = { listCommands: jest.fn(), getConfiguration: jest.fn() };
  const list = () => lastValueFrom(TestBed.inject(SlashCommandsFacade).listCommands('c', 'a'));

  beforeEach(() => {
    jest.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [SlashCommandsFacade, { provide: OpencodeConfigurationService, useValue: service }],
    });
  });

  it('lists the commands of the running environment', async () => {
    service.listCommands.mockReturnValue(of({ commands: [{ name: 'ship' }, { name: 'audit', source: 'skill' }] }));

    expect(await list()).toEqual([
      { name: '/audit', description: undefined, source: 'skill' },
      { name: '/ship', description: undefined, source: undefined },
    ]);
    expect(service.getConfiguration).not.toHaveBeenCalled();
  });

  it.each([
    ['does not answer', throwError(() => new Error('Stopped'))],
    ['knows none', of({ commands: [] })],
  ])('reads the configuration where the environment %s', async (_case, answer) => {
    service.listCommands.mockReturnValue(answer);
    service.getConfiguration.mockReturnValue(of({ config: { commands: { ship: { description: 'Ships' } } } }));

    expect((await list()).map(({ name }) => name)).toEqual(['/init', '/review', '/ship']);
    expect(service.getConfiguration).toHaveBeenCalledWith({ layer: 'agent', clientId: 'c', agentId: 'a' });
  });

  it('reports an error where the configuration cannot be read either', async () => {
    service.listCommands.mockReturnValue(of({ commands: [] }));
    service.getConfiguration.mockReturnValue(throwError(() => new Error('Gone')));

    await expect(list()).rejects.toThrow('Gone');
  });
});
