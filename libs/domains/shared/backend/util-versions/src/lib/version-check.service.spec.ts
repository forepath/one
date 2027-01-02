import { Column, type DataSource, Entity, PrimaryColumn } from 'typeorm';

import type { EntryLockService } from './entry-lock.service';
import { version } from './version';
import { VersionCheckService } from './version-check.service';

@Entity()
class Note {
  @PrimaryColumn()
  id!: string;

  @Column({ type: 'varchar' })
  text!: string;
}

describe('VersionCheckService', () => {
  const NOTE_VERSION = version(Note, ['text']);
  const notes = ['1', '2'].map((id) => Object.assign(new Note(), { id, text: id }));
  const findOne = jest.fn(async ({ where }: { where: { id: string } }) => notes.find(({ id }) => id === where.id));
  const run = jest.fn(async (_key: string, work: () => Promise<unknown>) => await work());
  const checks = new VersionCheckService(
    { getRepository: () => ({ findOne }) } as unknown as DataSource,
    { run } as unknown as EntryLockService,
  );

  it('checks each entry of a bulk action alone, so that the others are saved', async () => {
    const save = jest.fn(async (id: string) => id);
    const selected = [
      { id: '1', expected: NOTE_VERSION.of(notes[0]) },
      { id: '2', expected: 'old' },
    ];
    const results = await Promise.allSettled(
      selected.map(({ id, expected }) =>
        checks.run(
          { version: NOTE_VERSION, id, expected },
          () => save(id),
          () => ({ id, text: 'now' }),
        ),
      ),
    );

    expect(results[0]).toEqual({ status: 'fulfilled', value: '1' });
    expect(results[1]).toMatchObject({
      reason: { status: 409, response: { code: 'ENTRY_CHANGED', current: { id: '2', text: 'now' } } },
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('locks the entry by table and id, and only loads the fields of the version', async () => {
    await checks.run(
      { version: NOTE_VERSION, id: '1', expected: NOTE_VERSION.of(notes[0]) },
      async () => undefined,
      () => null,
    );

    expect(run).toHaveBeenLastCalledWith('Note:1', expect.any(Function));
    expect(findOne).toHaveBeenLastCalledWith({ where: { id: '1' }, select: { id: true, text: true } });
  });

  it('checks a value without a row, whose version the caller reads', async () => {
    const save = jest.fn(async () => 'saved');
    const change = (expected: string) =>
      checks.runValue(
        { key: 'setting:SMTP_HOST', expected },
        async () => '0',
        save,
        () => ({ value: null }),
      );

    await expect(change('0')).resolves.toBe('saved');
    await expect(change('older')).rejects.toMatchObject({
      response: { code: 'ENTRY_CHANGED', current: { value: null } },
    });
    expect(run).toHaveBeenLastCalledWith('setting:SMTP_HOST', expect.any(Function));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does not hide other errors of the database', async () => {
    findOne.mockRejectedValueOnce(new Error('connection lost'));

    await expect(
      checks.run(
        { version: NOTE_VERSION, id: '1', expected: 'v' },
        async () => undefined,
        () => null,
      ),
    ).rejects.toThrow('connection lost');
  });
});
