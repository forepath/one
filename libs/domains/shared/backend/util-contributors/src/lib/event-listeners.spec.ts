import { Logger } from '@nestjs/common';

import { type EventListener, listen } from './event-listener';
import { EventListeners } from './event-listeners';

class Good implements EventListener {
  readonly heard: string[] = [];

  onEvent({ type, scopeKey }: { type: string; scopeKey: string }): void {
    this.heard.push(`${type} ${scopeKey}`);
  }
}

class Broken implements EventListener {
  onEvent(): Promise<void> {
    return Promise.reject(new Error('broken'));
  }
}

describe('EventListeners', () => {
  it('reaches everybody who listens, also when one fails', async () => {
    const good = new Good();
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const listeners = new EventListeners({
      set: {
        registrations: [
          { key: 'a', listens: [listen('service.ended', Broken)] },
          { key: 'b', listens: [listen('service.ended', Good), listen('service.started', Broken)] },
          { key: 'c' },
        ],
      },
      instanceOf: (_registration: unknown, type: unknown) => (type === Good ? good : new Broken()),
    } as never);

    await listeners.deliver({ type: 'service.ended', data: {}, scopeKey: 't1' });

    expect(good.heard).toEqual(['service.ended t1']);
    expect(error).toHaveBeenCalledWith('a failed on service.ended: broken');
    error.mockRestore();
  });
});
