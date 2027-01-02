// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { isPermanentSpoolError } from '@decabill/output-api';

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { CollectionCaseFileSpool } from './collection-case-file.spool';

describe('CollectionCaseFileSpool', () => {
  const content = Buffer.from('file');
  const collection = { caseFile: jest.fn(async () => ({ fileName: 'case.json', content })) };
  const spool = new CollectionCaseFileSpool(collection as never);

  it('creates the file as data or as PDF', async () => {
    await expect(spool.run(createSpooledJob({ caseId: SPOOL_ID, fileKind: 'json' }))).resolves.toEqual({
      output: { content, fileName: 'case.json', contentType: 'application/json' },
    });
    await expect(spool.run(createSpooledJob({ caseId: SPOOL_ID }))).resolves.toMatchObject({
      output: { contentType: 'application/pdf' },
    });
    expect(collection.caseFile).toHaveBeenLastCalledWith(SPOOL_ID, 'pdf');
  });

  it('ends the job for other kinds of files', async () => {
    const error = await spool
      .run(createSpooledJob({ caseId: SPOOL_ID, fileKind: 'doc' }))
      .catch((reason: unknown) => reason);

    expect(isPermanentSpoolError(error)).toBe(true);
  });
});
