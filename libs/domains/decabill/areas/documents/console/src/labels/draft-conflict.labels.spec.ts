import { draftConflictRow } from './draft-conflict.labels';

describe('draftConflictRow', () => {
  const row = (field: string, mine: unknown, current: unknown) =>
    draftConflictRow({ field, mine, current, isMine: true } as never);

  it('shows values as the form does', () => {
    expect(row('name', 'A', '')).toEqual({ field: 'name', label: 'Name', mine: 'A', current: '-', isMine: true });
    expect(row('allowPaper', true, false)).toMatchObject({ mine: 'Yes', current: 'No' });
    expect(row('language', 'de', 'en')).toMatchObject({ mine: 'German', current: 'English' });
    expect(row('reminderFirstDays', 3, null)).toMatchObject({ mine: '3', current: '-' });
  });

  it('names the parties', () => {
    expect(row('parties', [{ name: 'Ada' }, { email: 'b@example.com' }], [])).toMatchObject({
      mine: 'Ada, b@example.com',
      current: '-',
    });
  });

  it('does not print the whole text of a document', () => {
    expect(row('definition', { blocks: [] }, { blocks: [{}] })).toMatchObject({
      mine: 'Your text',
      current: 'The saved text',
    });
  });
});
