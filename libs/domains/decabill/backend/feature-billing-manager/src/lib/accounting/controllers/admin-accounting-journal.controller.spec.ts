// archiver is ESM-only (not transformable by jest); the controller pulls it in through the export service.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { BadRequestException } from '@nestjs/common';

import { JOURNAL_LINK_TYPES } from '../constants/accounting.constants';

import { AdminAccountingJournalController } from './admin-accounting-journal.controller';

describe('AdminAccountingJournalController', () => {
  const journal = { findEntriesByLink: jest.fn() };
  const references = { label: jest.fn() };
  const controller = new AdminAccountingJournalController(
    {} as never,
    {} as never,
    journal as never,
    {} as never,
    {} as never,
    references as never,
    {} as never,
  );
  const linkType = JOURNAL_LINK_TYPES[0];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['an array (repeated query parameter)', ['a', 'b']],
    ['missing', undefined],
    ['empty', ''],
    ['too long', 'x'.repeat(65)],
  ])('rejects a targetId that is %s', async (_label, targetId) => {
    await expect(controller.byLink(linkType, targetId as never)).rejects.toThrow(BadRequestException);
    await expect(controller.referenceLabel(linkType, targetId as never)).rejects.toThrow(BadRequestException);
    expect(journal.findEntriesByLink).not.toHaveBeenCalled();
    expect(references.label).not.toHaveBeenCalled();
  });

  it('rejects an unknown linkType', async () => {
    await expect(controller.byLink('unknown', 'target-1')).rejects.toThrow(BadRequestException);
    expect(journal.findEntriesByLink).not.toHaveBeenCalled();
  });
});
