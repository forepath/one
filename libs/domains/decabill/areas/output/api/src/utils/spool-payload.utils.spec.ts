import { isPermanentSpoolError } from './spool-errors.utils';
import { readSpoolId, readSpoolText, toArchivePayload, toSpoolFileName } from './spool-payload.utils';

const ID = '11111111-1111-4111-8111-111111111111';
const errorOf = (read: () => unknown): unknown => {
  try {
    return read();
  } catch (error) {
    return error;
  }
};

describe('input of jobs', () => {
  it('reads ids', () => {
    expect(readSpoolId({ payload: { id: ID } }, 'id')).toBe(ID);

    for (const id of [undefined, null, 1, 'x', `${ID}0`, ID.replace('-4', '-1')]) {
      const error = errorOf(() => readSpoolId({ payload: { id } }, 'id'));

      expect(isPermanentSpoolError(error)).toBe(true);
      expect(error).toMatchObject({ message: 'Invalid download job input' });
    }

    expect(() => readSpoolId({ payload: {} }, 'id', 'Invalid printout job input')).toThrow('Invalid printout');
  });

  it('reads optional texts', () => {
    expect(readSpoolText({ payload: { kind: 'pdf' } }, 'kind', ['pdf', 'json'])).toBe('pdf');
    expect(['', null, undefined].map((kind) => readSpoolText({ payload: { kind } }, 'kind', ['pdf']))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);

    for (const kind of ['doc', 1, 'x'.repeat(65)]) {
      expect(() => readSpoolText({ payload: { kind } }, 'kind', ['pdf'])).toThrow('Invalid download job input');
    }
  });

  it('cleans names of files', () => {
    expect(toSpoolFileName('Invoice 1/2.pdf')).toBe('Invoice_1_2.pdf');
    expect(toSpoolFileName('')).toBe('document');
    expect(toSpoolFileName('', 'receipt')).toBe('receipt');
    expect(toSpoolFileName('x'.repeat(300))).toHaveLength(200);
  });

  // The ids of archived files are read by people who look for them in the job
  it('keep where the signed copy is', () => {
    expect(toArchivePayload({ storedFileId: 'file-1', storageKey: 'acme/a.csv' })).toEqual({
      archivedStoredFileId: 'file-1',
      archivedStorageKey: 'acme/a.csv',
    });
  });
});
