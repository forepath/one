import { PROVISIONED_SERVER_LISTENERS, type ProvisionedServerListener } from '@agenstra/provisioning-api';
import { Logger } from '@nestjs/common';

import { ServerListenersService } from './server-listeners.service';

describe('ServerListenersService', () => {
  const server = { id: 'r1', clientId: 'w1', providerType: 'acme', serverId: 's1' };
  const createService = (...listeners: ProvisionedServerListener[]) => {
    const contributions = jest.fn(() => listeners.map((value, i) => ({ registration: { key: `area-${i}` }, value })));

    return { contributions, service: new ServerListenersService({ contributions } as never) };
  };

  it('tells everybody who wants to know', () => {
    const [onCreated, onRemoved] = [jest.fn(), jest.fn()];
    const { contributions, service } = createService({ onCreated }, { onRemoved });

    service.announceCreated(server, 'u1');
    service.announceRemoved(server);

    expect(contributions).toHaveBeenCalledWith(PROVISIONED_SERVER_LISTENERS);
    expect(onCreated.mock.calls).toEqual([[server, 'u1']]);
    expect(onRemoved.mock.calls).toEqual([[server, undefined]]);
  });

  it('goes on after a mistake of one of them', async () => {
    const debug = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    const onCreated = jest.fn();
    const broken = () => {
      throw new Error('broken');
    };

    createService({ onCreated: broken }, { onCreated }).service.announceCreated(server);
    await new Promise(setImmediate);

    expect(onCreated).toHaveBeenCalled();
    expect(debug).toHaveBeenCalledWith('"area-0" failed after the change of a server: broken');
  });
});
