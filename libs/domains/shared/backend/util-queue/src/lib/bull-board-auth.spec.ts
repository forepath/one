import { assertBullBoardAuthConfigured } from './bull-board-auth';

describe('assertBullBoardAuthConfigured', () => {
  const originalEnv = process.env;
  const logger = { warn: jest.fn(), error: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv, QUEUE_ROLE: 'all' };
    process.env.QUEUE_BULL_BOARD_ENABLED = 'true';
    delete process.env.QUEUE_BULL_BOARD_USERNAME;
    delete process.env.QUEUE_BULL_BOARD_PASSWORD;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('does nothing when Bull Board is disabled', () => {
    process.env.QUEUE_BULL_BOARD_ENABLED = 'false';
    process.env.NODE_ENV = 'production';

    expect(() => assertBullBoardAuthConfigured(logger)).not.toThrow();
  });

  it('throws in production without credentials', () => {
    process.env.NODE_ENV = 'production';

    expect(() => assertBullBoardAuthConfigured(logger)).toThrow(
      'QUEUE_BULL_BOARD_USERNAME and QUEUE_BULL_BOARD_PASSWORD must both be set',
    );
  });

  it('throws when NODE_ENV is unset (treated as production)', () => {
    delete process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;
    process.env.QUEUE_BULL_BOARD_PASSWORD = 'bullmq';

    expect(() => assertBullBoardAuthConfigured(logger)).toThrow(/QUEUE_BULL_BOARD_USERNAME/);
  });

  it('passes in production when username and password are set', () => {
    process.env.NODE_ENV = 'production';
    process.env.QUEUE_BULL_BOARD_USERNAME = 'ops';
    process.env.QUEUE_BULL_BOARD_PASSWORD = 'bullmq';

    expect(() => assertBullBoardAuthConfigured(logger)).not.toThrow();
  });

  it('only warns in development', () => {
    process.env.NODE_ENV = 'development';

    expect(() => assertBullBoardAuthConfigured(logger)).not.toThrow();
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('QUEUE_BULL_BOARD_PASSWORD must be set'));
  });
});
