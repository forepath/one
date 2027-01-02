import { signal } from '@angular/core';

import { DraftComparison } from './draft-comparison.utils';

describe('DraftComparison', () => {
  const entry = (entryVersion: string, name = 'A', text = 'Old') => ({ id: 'x', entryVersion, name, text });

  function create() {
    const draft = signal<{ name: string; text: string } | null>(null);
    const saved = signal<ReturnType<typeof entry> | null>(entry('1'));
    const saving = signal(false);
    const comparison = new DraftComparison({
      draft,
      entry: saved,
      saving,
      draftOf: ({ name, text }: ReturnType<typeof entry>) => ({ name, text }),
      fieldsOf: (value) => value,
      fromFields: (fields) => fields,
    });

    comparison.start(entry('1'));

    return { draft, saved, saving, comparison };
  }

  it('knows unsaved edits', () => {
    const { draft, comparison } = create();

    expect(comparison.isDirty()).toBe(false);
    draft.set({ name: 'B', text: 'Old' });
    expect(comparison.isDirty()).toBe(true);
    expect(comparison.version()).toBe('1');
  });

  it('keeps the old version while somebody else has changed the text', () => {
    const { draft, saved, saving, comparison } = create();

    draft.set({ name: 'B', text: 'Old' });
    saving.set(true);
    saved.set(entry('2', 'A', 'New'));
    expect(comparison.isOutdated()).toBe(false);

    saving.set(false);
    expect(comparison.isOutdated()).toBe(true);
    expect(comparison.version()).toBe('1');
    expect(comparison.differences().map(({ field, isMine }) => [field, isMine])).toEqual([
      ['name', true],
      ['text', false],
    ]);
  });

  it('takes the new version when the text is the same, for example after adding a link', () => {
    const { saved, comparison } = create();

    saved.set(entry('2'));

    expect(comparison.isOutdated()).toBe(false);
    expect(comparison.version()).toBe('2');
  });

  it('puts the own changes on top of the others, unsaved', () => {
    const { draft, saved, comparison } = create();

    draft.set({ name: 'B', text: 'Old' });
    saved.set(entry('2', 'A', 'New'));
    comparison.isOpen.set(true);
    comparison.applyMine();

    expect(draft()).toEqual({ name: 'B', text: 'New' });
    expect(comparison.isDirty()).toBe(true);
    expect(comparison.isOutdated()).toBe(false);
    expect(comparison.version()).toBe('2');
    expect(comparison.isOpen()).toBe(false);
  });

  it('shows the saved entry after discarding', () => {
    const { draft, saved, comparison } = create();

    draft.set({ name: 'B', text: 'Old' });
    saved.set(entry('2', 'A', 'New'));
    comparison.discardMine();

    expect(draft()).toEqual({ name: 'A', text: 'New' });
    expect(comparison.isDirty()).toBe(false);
  });

  it('treats saved edits as the new basis, even if the server has tidied them up', () => {
    const { draft, saved, comparison } = create();

    draft.set({ name: 'B ', text: 'Old' });
    saved.set(entry('2', 'B'));
    comparison.markSaved(JSON.stringify(draft()));

    expect(comparison.isDirty()).toBe(false);
    expect(comparison.isOutdated()).toBe(false);
  });
});
