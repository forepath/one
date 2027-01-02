import {
  permanentSpoolError,
  SpoolJobKind,
  SpoolJobStatus,
  type SpoolKindHandler,
  SpoolOutputTarget,
} from '@decabill/output-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { OUTPUT_SETTINGS } from '../constants/output.settings';
import type { SpoolJobEntity } from '../entities/spool-job.entity';

import { SpoolerService } from './spooler.service';

describe('SpoolerService', () => {
  const env = process.env;
  const job = (patch: Partial<SpoolJobEntity> = {}): SpoolJobEntity =>
    ({
      id: 'job-1',
      tenantId: 'tenant-a',
      kind: SpoolJobKind.INVENTORY_LABELS,
      status: SpoolJobStatus.PROCESSING,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: 'Labels',
      payload: { labels: {} },
      attempts: 1,
      createdAt: new Date('2026-11-25T10:00:00Z'),
      ...patch,
    }) as SpoolJobEntity;
  const repository = {
    create: jest.fn(async (dto: Partial<SpoolJobEntity>) => job({ ...dto, status: SpoolJobStatus.QUEUED })),
    findById: jest.fn(),
    getById: jest.fn(),
    startProcessing: jest.fn(),
    complete: jest.fn(),
    recordFailure: jest.fn(async () => true),
    cancelQueued: jest.fn(),
    requeueFailed: jest.fn(),
    readOutput: jest.fn(),
    listStale: jest.fn(),
    touch: jest.fn(),
    purgeFinishedBefore: jest.fn(),
    list: jest.fn(),
    countByStatus: jest.fn(),
  };
  const auditLog = { log: jest.fn() };
  const queue = { enqueue: jest.fn() };
  const notifications = { publishSpoolJob: jest.fn() };
  const handler: jest.Mocked<Required<SpoolKindHandler<Buffer>>> = {
    run: jest.fn(),
    onAbandoned: jest.fn(),
    prepareRetry: jest.fn(),
  };
  const isKnown = (kind: SpoolJobKind) => kind === SpoolJobKind.INVENTORY_LABELS;
  const kinds = {
    find: (kind: SpoolJobKind) => (isKnown(kind) ? { kind } : null),
    findHandler: (kind: SpoolJobKind) => (isKnown(kind) ? handler : null),
  };
  let service: SpoolerService;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env };
    service = new SpoolerService(
      repository as never,
      kinds as never,
      notifications as never,
      auditLog as never,
      OUTPUT_SETTINGS.values,
      queue as never,
    );
  });

  afterAll(() => {
    process.env = env;
  });

  const inTenant = <T>(run: () => Promise<T>) => runWithTenantId('tenant-a', run);

  it('creates queued jobs and hands them to the queue; refuses unknown kinds', async () => {
    const created = await inTenant(() =>
      service.create({
        kind: SpoolJobKind.INVENTORY_LABELS,
        outputTarget: SpoolOutputTarget.DOWNLOAD,
        title: 'x'.repeat(300),
        payload: { labels: { kinds: ['property'] } },
        createdByUserId: 'admin-1',
      }),
    );

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'queued', attempts: 0, createdByUserId: 'admin-1' }),
    );
    expect((repository.create.mock.calls[0][0] as SpoolJobEntity).title).toHaveLength(255);
    expect(queue.enqueue).toHaveBeenCalledWith({ spoolJobId: created.id, tenantId: 'tenant-a' });

    await expect(
      inTenant(() =>
        service.create({
          kind: SpoolJobKind.PROJECT_EFFORT_REPORT,
          outputTarget: SpoolOutputTarget.DOWNLOAD,
          title: 'x',
          payload: {},
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps the job queued when the queue is unavailable (repair adds it again)', async () => {
    queue.enqueue.mockRejectedValueOnce(new Error('redis down'));

    await expect(
      inTenant(() =>
        service.create({
          kind: SpoolJobKind.INVENTORY_LABELS,
          outputTarget: SpoolOutputTarget.DOWNLOAD,
          title: 'x',
          payload: {},
        }),
      ),
    ).resolves.toEqual(expect.objectContaining({ status: 'queued' }));
  });

  describe('execute', () => {
    it('skips jobs of another tenant and jobs that are no longer pending', async () => {
      repository.findById.mockResolvedValueOnce(job({ tenantId: 'tenant-b' }));
      await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));
      expect(repository.startProcessing).not.toHaveBeenCalled();

      repository.findById.mockResolvedValueOnce(job());
      repository.startProcessing.mockResolvedValueOnce(null);
      await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));
      expect(handler.run).not.toHaveBeenCalled();
    });

    it('stores the output and completes the job', async () => {
      const output = { content: Buffer.from('%PDF'), fileName: 'labels.pdf', contentType: 'application/pdf' };

      repository.findById.mockResolvedValue(job());
      repository.startProcessing.mockResolvedValue(job());
      handler.run.mockResolvedValue({ output, payload: { count: 3 } });

      await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));

      expect(repository.complete).toHaveBeenCalledWith('job-1', output, { payload: { labels: {}, count: 3 } });
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'spool_job.complete' }));
      expect(notifications.publishSpoolJob).toHaveBeenCalledWith(
        'spool_job.completed',
        expect.objectContaining({ id: 'job-1' }),
        expect.objectContaining({ status: 'completed', errorCode: null }),
      );
    });

    it('requeues transient failures for the next attempt and fails for good on the last one', async () => {
      repository.findById.mockResolvedValue(job());
      repository.startProcessing.mockResolvedValue(job());
      handler.run.mockRejectedValue(new Error('chromium crashed'));

      await expect(inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }))).rejects.toThrow(
        'chromium crashed',
      );
      expect(repository.recordFailure).toHaveBeenLastCalledWith('job-1', 'chromium crashed', false);
      expect(handler.onAbandoned).not.toHaveBeenCalled();
      // Retried attempts are not final: no webhook yet.
      expect(notifications.publishSpoolJob).not.toHaveBeenCalled();

      await expect(
        inTenant(() => service.execute('job-1', { attemptsMade: 2, maxAttempts: 3 })),
      ).resolves.toBeUndefined();
      expect(repository.recordFailure).toHaveBeenLastCalledWith('job-1', 'chromium crashed', true);
      expect(handler.onAbandoned).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }), 'failed');
      expect(auditLog.log).toHaveBeenCalledWith(expect.objectContaining({ process: 'spool_job.fail', level: 'error' }));
      expect(notifications.publishSpoolJob).toHaveBeenCalledWith(
        'spool_job.failed',
        expect.objectContaining({ id: 'job-1' }),
        expect.objectContaining({ status: 'failed', errorCode: 'retries_exhausted' }),
      );
    });

    it('fails permanent errors (and 4xx) right away', async () => {
      repository.findById.mockResolvedValue(job());
      repository.startProcessing.mockResolvedValue(job());
      handler.run.mockRejectedValueOnce(permanentSpoolError('no email'));
      await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));
      expect(repository.recordFailure).toHaveBeenLastCalledWith('job-1', 'no email', true);
      expect(notifications.publishSpoolJob).toHaveBeenLastCalledWith(
        'spool_job.failed',
        expect.anything(),
        expect.objectContaining({ errorCode: 'permanent_error' }),
      );

      handler.run.mockRejectedValueOnce(new BadRequestException('Customer has no postal address'));
      await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));
      expect(repository.recordFailure).toHaveBeenLastCalledWith('job-1', 'Customer has no postal address', true);
    });

    it('refuses oversized outputs', async () => {
      repository.findById.mockResolvedValue(job());
      repository.startProcessing.mockResolvedValue(job());
      handler.run.mockResolvedValue({
        output: { content: Buffer.alloc(51 * 1024 * 1024), fileName: 'big.pdf', contentType: 'application/pdf' },
      });

      await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));

      expect(repository.complete).not.toHaveBeenCalled();
      expect(repository.recordFailure).toHaveBeenCalledWith('job-1', expect.stringMatching(/too large/), true);
    });
  });

  describe('cancel / retry / output', () => {
    it('cancels only queued jobs and lets the handler clean up', async () => {
      repository.getById.mockResolvedValue(job({ status: SpoolJobStatus.QUEUED }));
      repository.cancelQueued.mockResolvedValueOnce(true);

      await inTenant(() => service.cancel('job-1', 'admin-1'));
      expect(handler.onAbandoned).toHaveBeenCalledWith(expect.anything(), 'cancelled');
      expect(notifications.publishSpoolJob).toHaveBeenCalledWith(
        'spool_job.canceled',
        expect.objectContaining({ id: 'job-1' }),
        expect.objectContaining({ status: 'cancelled' }),
      );

      repository.cancelQueued.mockResolvedValueOnce(false);
      await expect(inTenant(() => service.cancel('job-1'))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('retries only failed jobs with the payload prepared by the handler', async () => {
      repository.getById.mockResolvedValueOnce(job({ status: SpoolJobStatus.COMPLETED }));
      await expect(inTenant(() => service.retry('job-1'))).rejects.toBeInstanceOf(BadRequestException);

      repository.getById.mockResolvedValue(job({ status: SpoolJobStatus.FAILED }));
      handler.prepareRetry.mockResolvedValue({ fresh: true });
      repository.requeueFailed.mockResolvedValue(true);

      await inTenant(() => service.retry('job-1', 'admin-1'));

      expect(repository.requeueFailed).toHaveBeenCalledWith('job-1', { fresh: true });
      expect(queue.enqueue).toHaveBeenCalled();
    });

    it('serves the file of completed jobs only', async () => {
      repository.getById.mockResolvedValueOnce(job({ status: SpoolJobStatus.FAILED }));
      await expect(inTenant(() => service.getOutput('job-1'))).rejects.toBeInstanceOf(NotFoundException);

      repository.getById.mockResolvedValue(
        job({ status: SpoolJobStatus.COMPLETED, fileName: 'labels.pdf', contentType: 'application/pdf' }),
      );
      repository.readOutput.mockResolvedValueOnce(null);
      await expect(inTenant(() => service.getOutput('job-1'))).rejects.toThrow(/no longer available/);

      repository.readOutput.mockResolvedValueOnce(Buffer.from('%PDF'));
      await expect(inTenant(() => service.getOutput('job-1'))).resolves.toEqual({
        content: Buffer.from('%PDF'),
        fileName: 'labels.pdf',
        contentType: 'application/pdf',
      });
    });
  });

  it('adds lost jobs to the queue again and deletes old ones', async () => {
    const now = new Date('2026-11-25T12:00:00Z');

    process.env.BILLING_SPOOLER_RETENTION_DAYS = '3';
    repository.listStale.mockResolvedValue([job({ status: SpoolJobStatus.QUEUED, tenantId: 'tenant-b' })]);
    repository.purgeFinishedBefore.mockResolvedValue(4);

    await expect(service.repair(now)).resolves.toEqual({ requeued: 1, purged: 4 });

    expect(repository.touch).toHaveBeenCalledWith('job-1');
    expect(queue.enqueue).toHaveBeenCalledWith({ spoolJobId: 'job-1', tenantId: 'tenant-b' });
    expect(repository.purgeFinishedBefore).toHaveBeenCalledWith(new Date('2026-11-22T12:00:00Z'), [
      'completed',
      'failed',
      'cancelled',
    ]);
  });

  it.each([undefined, '', '0', '366', 'abc'])(
    'keeps finished jobs for a week when the setting is %p',
    async (value) => {
      if (value === undefined) delete process.env.BILLING_SPOOLER_RETENTION_DAYS;
      else process.env.BILLING_SPOOLER_RETENTION_DAYS = value;

      repository.listStale.mockResolvedValue([]);
      await service.repair(new Date('2026-11-25T12:00:00Z'));

      expect(repository.listStale).toHaveBeenCalledWith(
        new Date('2026-11-25T11:58:00Z'),
        new Date('2026-11-25T11:45:00Z'),
        200,
      );
      expect(repository.purgeFinishedBefore).toHaveBeenCalledWith(new Date('2026-11-18T12:00:00Z'), expect.anything());
    },
  );

  it.each([
    ['offer', { offerId: 'd1' }, {}],
    ['dunning_notice', {}, { noticeId: 'd1' }],
    ['invoice', { invoiceId: 'd1' }, {}],
    // Neither is an invoice, but the entries have always been written like this.
    ['order_confirmation', { invoiceId: 'd1' }, {}],
    ['signed_document', { invoiceId: 'd1' }, {}],
  ])('names the document in the audit log: %s', async (documentType, reference, context) => {
    repository.getById.mockResolvedValue(job({ status: SpoolJobStatus.QUEUED, documentType, documentId: 'd1' }));
    repository.cancelQueued.mockResolvedValueOnce(true);

    await inTenant(() => service.cancel('job-1', 'admin-1'));

    expect(auditLog.log).toHaveBeenCalledWith({
      process: 'spool_job.cancel',
      level: 'info',
      message: 'Cancelled spool job: Labels',
      ...reference,
      context: { spoolJobId: 'job-1', kind: 'print.inventory_labels', ...context, adminUserId: 'admin-1' },
    });
  });

  it('fails a job whose kind is gone, and keeps its error short', async () => {
    const gone = job({ kind: 'print.gone' as SpoolJobKind });

    repository.findById.mockResolvedValue(gone);
    repository.startProcessing.mockResolvedValue(gone);
    await inTenant(() => service.execute('job-1', { attemptsMade: 0, maxAttempts: 3 }));

    expect(repository.recordFailure).toHaveBeenCalledWith('job-1', 'No handler for spool job kind print.gone', true);
    expect(notifications.publishSpoolJob).toHaveBeenCalledWith(
      'spool_job.failed',
      gone,
      expect.objectContaining({ errorCode: 'no_handler' }),
    );
  });
});
