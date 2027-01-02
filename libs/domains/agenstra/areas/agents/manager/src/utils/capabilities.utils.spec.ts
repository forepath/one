import { describeCapabilities } from './capabilities.utils';

describe('describeCapabilities', () => {
  it('only names what API clients know', () => {
    const provider = {
      getCapabilities: () => ({
        transport: 'http',
        supportsChat: true,
        supportsStreaming: true,
        supportsToolEvents: false,
        supportsQuestions: false,
        internal: 'secret',
      }),
    };

    expect(describeCapabilities(provider as never)).toEqual({
      transport: 'http',
      supportsChat: true,
      supportsStreaming: true,
      supportsToolEvents: false,
      supportsQuestions: false,
    });
  });
});
