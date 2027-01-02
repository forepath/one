import { SessionGatewayBase } from './session.gateway.base';

describe('SessionGatewayBase', () => {
  const sessions = { connect: jest.fn(), disconnect: jest.fn() };

  class TestGateway extends SessionGatewayBase<{ userId: string; scopeKey: string }> {
    protected readonly sessions = sessions as never;
  }

  it('signs connections in and forgets them when they close', async () => {
    const gateway = new TestGateway();
    const socket = { id: 's1' } as never;

    await gateway.handleConnection(socket);
    expect(sessions.connect).toHaveBeenCalledWith(socket);

    gateway.handleDisconnect(socket);
    expect(sessions.disconnect).toHaveBeenCalledWith(socket);
  });
});
