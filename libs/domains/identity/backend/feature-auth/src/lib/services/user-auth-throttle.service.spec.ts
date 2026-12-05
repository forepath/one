import { HttpException } from '@nestjs/common';

import {
  computeUserAuthLockMs,
  SECURITY_EMAIL_SEND_LIMIT,
  UserAuthThrottleService,
} from './user-auth-throttle.service';

describe('UserAuthThrottleService', () => {
  const attempts = {
    find: jest.fn(),
    incrementFailures: jest.fn(),
    setLockedUntil: jest.fn(),
    reset: jest.fn(),
    tryReserveEmailSend: jest.fn(),
    releaseEmailSend: jest.fn(),
  };
  let service: UserAuthThrottleService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new UserAuthThrottleService(attempts as never);
  });

  it('computes exponential backoff from the fifth failure, capped at one hour', () => {
    expect(computeUserAuthLockMs(4)).toBe(0);
    expect(computeUserAuthLockMs(5)).toBe(60_000);
    expect(computeUserAuthLockMs(6)).toBe(120_000);
    expect(computeUserAuthLockMs(10)).toBe(32 * 60_000);
    expect(computeUserAuthLockMs(11)).toBe(60 * 60_000);
    expect(computeUserAuthLockMs(500)).toBe(60 * 60_000);
  });

  it('throws 429 AUTH_THROTTLED while the factor is locked', async () => {
    attempts.find.mockResolvedValue({ lockedUntil: new Date(Date.now() + 30_000) });

    try {
      await service.assertNotLocked('user-1', 'password');
      fail('expected 429');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
      expect((error as HttpException).getResponse()).toEqual(
        expect.objectContaining({ code: 'AUTH_THROTTLED', retryAfterSeconds: expect.any(Number) }),
      );
    }
  });

  it('passes when there is no lock or it expired', async () => {
    attempts.find.mockResolvedValueOnce(null).mockResolvedValueOnce({ lockedUntil: new Date(Date.now() - 1) });

    await expect(service.assertNotLocked('user-1', 'password')).resolves.toBeUndefined();
    await expect(service.assertNotLocked('user-1', 'password')).resolves.toBeUndefined();
  });

  it('locks only once the threshold is reached', async () => {
    attempts.incrementFailures.mockResolvedValueOnce(4).mockResolvedValueOnce(5);

    await service.recordFailure('user-1', 'second_factor');
    expect(attempts.setLockedUntil).not.toHaveBeenCalled();

    await service.recordFailure('user-1', 'second_factor');
    expect(attempts.setLockedUntil).toHaveBeenCalledWith('user-1', 'second_factor', expect.any(Date));
  });

  it('resets the counter on success', async () => {
    await service.recordSuccess('user-1', 'password_reset');

    expect(attempts.reset).toHaveBeenCalledWith('user-1', 'password_reset');
  });

  it('reserves security emails with the per-account limit', async () => {
    attempts.tryReserveEmailSend.mockResolvedValue(false);

    await expect(service.tryReserveEmail('user-1', 'reset_email')).resolves.toBe(false);
    expect(attempts.tryReserveEmailSend).toHaveBeenCalledWith(
      'user-1',
      'reset_email',
      expect.any(Date),
      SECURITY_EMAIL_SEND_LIMIT,
    );
    expect(SECURITY_EMAIL_SEND_LIMIT).toEqual({ minIntervalMs: 60_000, maxPerWindow: 5, windowMs: 3_600_000 });
  });
});
