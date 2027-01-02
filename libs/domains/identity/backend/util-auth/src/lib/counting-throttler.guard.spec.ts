import { duplexPair } from 'node:stream';

import { markExchangedPat, markInternalMcpConnection } from '@forepath/shared/backend/util-access';
import { ExecutionContext } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';

const recordSharedCounter = jest.fn();

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({
  recordSharedCounter: (...args: unknown[]) => recordSharedCounter(...args),
}));

import { BullBoardSkippingThrottlerGuard } from './bull-board-throttler.guard';
import { CountingThrottlerGuard } from './counting-throttler.guard';

describe('CountingThrottlerGuard', () => {
  const context = {} as ExecutionContext;
  const detail = {} as ThrottlerLimitDetail;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('is a ThrottlerGuard', () => {
    const guard = Object.create(CountingThrottlerGuard.prototype) as CountingThrottlerGuard;

    expect(guard).toBeInstanceOf(ThrottlerGuard);
  });

  it('counts rate_limit.rejected_total without labels and still throws the throttling exception', async () => {
    const guard = Object.create(CountingThrottlerGuard.prototype) as CountingThrottlerGuard;
    const parentSpy = jest
      .spyOn(
        ThrottlerGuard.prototype as unknown as { throwThrottlingException: () => Promise<void> },
        'throwThrottlingException',
      )
      .mockImplementation(async () => {
        throw new ThrottlerException();
      });

    await expect(guard['throwThrottlingException'](context, detail)).rejects.toBeInstanceOf(ThrottlerException);

    expect(recordSharedCounter).toHaveBeenCalledTimes(1);
    expect(recordSharedCounter).toHaveBeenCalledWith('rate_limit.rejected_total');
    expect(parentSpy).toHaveBeenCalledWith(context, detail);

    parentSpy.mockRestore();
  });

  it('BullBoardSkippingThrottlerGuard inherits the counting behaviour', async () => {
    const guard = Object.create(BullBoardSkippingThrottlerGuard.prototype) as BullBoardSkippingThrottlerGuard;
    const parentSpy = jest
      .spyOn(
        ThrottlerGuard.prototype as unknown as { throwThrottlingException: () => Promise<void> },
        'throwThrottlingException',
      )
      .mockImplementation(async () => {
        throw new ThrottlerException();
      });

    expect(guard).toBeInstanceOf(CountingThrottlerGuard);
    await expect(guard['throwThrottlingException'](context, detail)).rejects.toBeInstanceOf(ThrottlerException);
    expect(recordSharedCounter).toHaveBeenCalledWith('rate_limit.rejected_total');

    parentSpy.mockRestore();
  });

  describe('tracker', () => {
    const guard = Object.create(CountingThrottlerGuard.prototype) as CountingThrottlerGuard;

    it('counts by address by default', async () => {
      await expect(guard['getTracker']({ ip: '10.0.0.1', originalUrl: '/api/invoices' })).resolves.toBe('10.0.0.1');
    });

    it('counts calls of the MCP server by user', async () => {
      const [, socket] = duplexPair();

      markInternalMcpConnection(socket, 'user-1');

      await expect(guard['getTracker']({ ip: '10.0.0.1', socket })).resolves.toBe('mcp:user-1');
    });

    it('counts MCP requests by the owner of a verified token only', async () => {
      const verified = { ip: '10.0.0.1', originalUrl: '/api/mcp/acme' };

      markExchangedPat(verified, 'user-1');

      await expect(guard['getTracker'](verified)).resolves.toBe('mcp:user-1');
      await expect(guard['getTracker']({ ...verified, originalUrl: '/api/clients' })).resolves.toBe('10.0.0.1');
      await expect(guard['getTracker']({ ip: '10.0.0.1', originalUrl: '/api/mcp' })).resolves.toBe('10.0.0.1');
    });
  });
});
