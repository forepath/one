import { UserAuthAttemptsRepository } from './user-auth-attempts.repository';

describe('UserAuthAttemptsRepository', () => {
  const repository = { query: jest.fn(), findOne: jest.fn(), update: jest.fn(), delete: jest.fn() };
  let attempts: UserAuthAttemptsRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    attempts = new UserAuthAttemptsRepository(repository as never);
  });

  it('increments failures with an atomic upsert and returns the new count', async () => {
    const at = new Date();

    repository.query.mockResolvedValue([{ failure_count: '6' }]);

    await expect(attempts.incrementFailures('user-1', 'password', at)).resolves.toBe(6);
    expect(repository.query).toHaveBeenCalledWith(expect.stringContaining('ON CONFLICT ("user_id", "factor")'), [
      'user-1',
      'password',
      at,
    ]);
  });

  it('reserves an email send only when the upsert returned a row', async () => {
    const at = new Date('2026-12-05T12:00:00.000Z');
    const limit = { minIntervalMs: 60_000, maxPerWindow: 5, windowMs: 3_600_000 };

    repository.query.mockResolvedValueOnce([{ failure_count: 1 }]).mockResolvedValueOnce([]);

    await expect(attempts.tryReserveEmailSend('user-1', 'reset_email', at, limit)).resolves.toBe(true);
    await expect(attempts.tryReserveEmailSend('user-1', 'reset_email', at, limit)).resolves.toBe(false);
    expect(repository.query).toHaveBeenCalledWith(expect.stringContaining('RETURNING "failure_count"'), [
      'user-1',
      'reset_email',
      at,
      new Date('2026-12-05T11:00:00.000Z'),
      new Date('2026-12-05T11:59:00.000Z'),
      5,
    ]);
  });

  it('resets a factor by deleting its row', async () => {
    await attempts.reset('user-1', 'second_factor');

    expect(repository.delete).toHaveBeenCalledWith({ userId: 'user-1', factor: 'second_factor' });
  });
});
