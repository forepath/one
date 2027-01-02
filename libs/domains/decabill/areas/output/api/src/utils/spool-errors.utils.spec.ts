import { assertDeliveryClaim, endWhenMissing, isPermanentSpoolError, permanentSpoolError } from './spool-errors.utils';

describe('errors of jobs', () => {
  it('tells errors that end a job from others', () => {
    expect(isPermanentSpoolError(permanentSpoolError('Gone'))).toBe(true);
    expect(permanentSpoolError('Gone').message).toBe('Gone');
    expect(isPermanentSpoolError(new Error('Gone'))).toBe(false);
    expect(isPermanentSpoolError('Gone')).toBe(false);
  });

  it('ends the job only when something is missing', async () => {
    const answer = (status: number): Error => Object.assign(new Error(`${status}`), { getStatus: () => status });

    await expect(endWhenMissing(Promise.resolve(1))).resolves.toBe(1);
    await expect(endWhenMissing(Promise.reject(answer(404)))).rejects.toEqual(permanentSpoolError('404'));
    await expect(endWhenMissing(Promise.reject(answer(503)))).rejects.toMatchObject({ name: 'Error', message: '503' });
    await expect(endWhenMissing(Promise.reject(new Error('timeout')))).rejects.toMatchObject({ name: 'Error' });
  });

  it('sends a document only for the date that the job has written', () => {
    const at = new Date('2027-01-02T10:00:00.000Z');

    expect(() => assertDeliveryClaim(at, at)).not.toThrow();
    expect(() => assertDeliveryClaim(at.toISOString(), at)).not.toThrow();
    expect(() => assertDeliveryClaim(null, null)).not.toThrow();
    expect(() => assertDeliveryClaim(null, at)).toThrow('The document is no longer waiting for this delivery');
    expect(() => assertDeliveryClaim(new Date(at.getTime() + 1), at)).toThrow('no longer waiting');
  });
});
