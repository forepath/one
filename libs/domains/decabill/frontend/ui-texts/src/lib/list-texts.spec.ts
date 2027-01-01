import { fpcRunBulk } from '@forepath/shared/frontend/ui-components';

import { dbBulkSummary, dbCopyIdItem, dbOpenItem } from './list-texts';

describe('list texts', () => {
  it('builds the entries that every row menu has', () => {
    expect(dbOpenItem()).toEqual({ id: 'open', label: 'Open', icon: 'box-arrow-up-right' });
    expect(dbCopyIdItem()).toEqual(expect.objectContaining({ id: 'copy-id', dividerBefore: true }));
  });

  it('says how many items of a bulk action were done, not allowed or failed', async () => {
    const result = await fpcRunBulk(['a', 'b', 'c'], async (item) => {
      if (item === 'b') throw { status: 403, message: 'forbidden' };

      if (item === 'c') throw new Error('boom');
    });
    const summary = dbBulkSummary(result, (item) => item.toUpperCase());

    expect(summary.tone).toBe('warning');

    for (const part of ['1 done', '1 not allowed', '1 failed']) expect(summary.message).toContain(part);
  });
});
