import { BadRequestException, HttpException, InternalServerErrorException } from '@nestjs/common';

import { describeSpoolError, endsSpoolJob, toSpoolJob } from './spool-jobs.utils';

describe('spool jobs', () => {
  const createdAt = new Date('2027-01-02T10:00:00.000Z');
  const job = (patch: object) =>
    toSpoolJob({ id: 'j', kind: 'document.send', payload: {}, attempts: 0, createdAt, ...patch } as never);

  it('are shown with what can be done with them', () => {
    expect(job({ status: 'completed', fileName: 'a.pdf' })).toMatchObject({ hasFile: true, canRetry: false });
    expect(job({ status: 'completed' })).toMatchObject({ hasFile: false, startedAt: null, error: null });
    expect(job({ status: 'failed', fileName: 'a.pdf' })).toMatchObject({ hasFile: false, canRetry: true });
    expect(job({ status: 'queued', startedAt: createdAt })).toMatchObject({
      canCancel: true,
      startedAt: '2027-01-02T10:00:00.000Z',
    });
  });

  it('name the letter at the postal service', () => {
    expect(job({ payload: { externalLetterId: 'ext' } }).externalLetterId).toBe('ext');
    expect(job({ payload: { externalLetterId: 1 } }).externalLetterId).toBeNull();
  });

  it('say why they failed', () => {
    expect(describeSpoolError(new BadRequestException(['a', 'b']))).toBe('a; b');
    expect(describeSpoolError(new HttpException('plain', 400))).toBe('plain');
    expect(describeSpoolError(new Error('broken'))).toBe('broken');
    expect(describeSpoolError('broken')).toBe('Unknown error');
  });

  it('end when the same answer would come again', () => {
    expect(endsSpoolJob(new BadRequestException())).toBe(true);
    expect([408, 429, 500].map((status) => endsSpoolJob(new HttpException('x', status)))).toEqual([
      false,
      false,
      false,
    ]);
    expect(endsSpoolJob(new InternalServerErrorException())).toBe(false);
    expect(endsSpoolJob(new Error())).toBe(false);
  });
});
