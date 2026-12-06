import { IsNull, LessThan } from 'typeorm';

import { RefreshSessionsRepository } from './refresh-sessions.repository';

describe('RefreshSessionsRepository', () => {
  const repository = {
    create: jest.fn((data) => data),
    save: jest.fn(async (data) => ({ id: 'sid-1', ...data })),
    findOne: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  let sessions: RefreshSessionsRepository;

  beforeEach(() => {
    jest.clearAllMocks();
    sessions = new RefreshSessionsRepository(repository as never);
  });

  it('rotates only the current token of a live session (compare-and-set)', async () => {
    const at = new Date();
    const idle = new Date(at.getTime() + 1000);

    repository.update.mockResolvedValueOnce({ affected: 1 }).mockResolvedValueOnce({ affected: 0 });

    await expect(sessions.rotate('sid-1', 'old', 'new', at, idle)).resolves.toBe(true);
    await expect(sessions.rotate('sid-1', 'old', 'new', at, idle)).resolves.toBe(false);
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'sid-1', tokenHash: 'old', revokedAt: IsNull() },
      { tokenHash: 'new', previousTokenHash: 'old', rotatedAt: at, lastUsedAt: at, idleExpiresAt: idle },
    );
  });

  it('revokes one live session with a reason', async () => {
    repository.update.mockResolvedValue({ affected: 1 });

    await expect(sessions.revoke('sid-1', 'reuse')).resolves.toBe(true);
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'sid-1', revokedAt: IsNull() },
      { revokedAt: expect.any(Date), revokedReason: 'reuse' },
    );
  });

  it('revokes every live session of a user', async () => {
    repository.update.mockResolvedValue({ affected: 3 });

    await expect(sessions.revokeAllForUser('user-1', 'logout_all')).resolves.toBe(3);
    expect(repository.update).toHaveBeenCalledWith(
      { userId: 'user-1', revokedAt: IsNull() },
      { revokedAt: expect.any(Date), revokedReason: 'logout_all' },
    );
  });

  it('looks sessions up by current and previous token hash', async () => {
    repository.findOne.mockResolvedValue(null);

    await sessions.findByTokenHash('h1');
    await sessions.findByPreviousTokenHash('h0');

    expect(repository.findOne).toHaveBeenNthCalledWith(1, { where: { tokenHash: 'h1' } });
    expect(repository.findOne).toHaveBeenNthCalledWith(2, { where: { previousTokenHash: 'h0' } });
  });

  it('deletes sessions past their absolute expiry', async () => {
    const before = new Date();

    await sessions.deleteExpired(before);

    expect(repository.delete).toHaveBeenCalledWith({ absoluteExpiresAt: LessThan(before) });
  });
});
