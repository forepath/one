// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { permanentSpoolError } from '@decabill/output-api';
import { NotFoundException } from '@nestjs/common';

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { DunningNoticeSpool } from './dunning-notice.spool';

describe('DunningNoticeSpool', () => {
  const content = Buffer.from('file');
  const dunning = { noticePdf: jest.fn(async () => ({ notice: { number: 'DUN 1' }, content })) };
  const spool = new DunningNoticeSpool(dunning as never);

  it('prints the notice', async () => {
    await expect(spool.run(createSpooledJob({ noticeId: SPOOL_ID }))).resolves.toEqual({
      output: { content, fileName: 'DUN_1.pdf', contentType: 'application/pdf' },
    });
  });

  it('ends the job without one', async () => {
    await expect(spool.run(createSpooledJob({ noticeId: 'x' }))).rejects.toThrow('Invalid download job input');

    dunning.noticePdf.mockRejectedValueOnce(new NotFoundException('Dunning notice not found'));
    await expect(spool.run(createSpooledJob({ noticeId: SPOOL_ID }))).rejects.toEqual(
      permanentSpoolError('Dunning notice not found'),
    );
  });
});
