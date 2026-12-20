import { BadRequestException } from '@nestjs/common';

import { DEFAULT_DUNNING_LEVELS } from '../constants/dunning.constants';

import { cleanDunningText, DunningLevelsService, localizeDunningLevel } from './dunning-levels.service';

describe('DunningLevelsService', () => {
  const repository = {
    findForTenant: jest.fn(),
    replaceForTenant: jest.fn(),
    deleteForTenant: jest.fn(),
  };
  const service = new DunningLevelsService(repository as never);
  const level = (overrides: Record<string, unknown> = {}) => ({
    name: 'Reminder',
    daysAfterPrevious: 7,
    paymentDeadlineDays: 10,
    costReimbursement: 0,
    introText: null,
    closingText: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    repository.findForTenant.mockResolvedValue([]);
  });

  it('falls back to the built-in levels', async () => {
    const view = await service.view();

    expect(view.defaults).toBe(true);
    expect(view.levels.map((l) => l.level)).toEqual(DEFAULT_DUNNING_LEVELS.map((l) => l.level));
    expect(view.levels.every((l) => l.level > 1 || l.costReimbursement === 0)).toBe(true);
  });

  it('maps tenant rows', async () => {
    repository.findForTenant.mockResolvedValue([
      {
        level: 1,
        name: 'A',
        daysAfterPrevious: 3,
        paymentDeadlineDays: 5,
        costReimbursement: '0',
        introText: null,
        closingText: null,
      },
    ]);

    await expect(service.view()).resolves.toMatchObject({ defaults: false, levels: [{ level: 1, name: 'A' }] });
  });

  it('numbers the levels by order and cleans texts', async () => {
    await service.replace([
      level({ name: '  First\n' }),
      level({ costReimbursement: 2.5, introText: 'a\u0007b\r\nc' }),
    ]);

    expect(repository.replaceForTenant).toHaveBeenCalledWith([
      expect.objectContaining({ level: 1, name: 'First', costReimbursement: 0 }),
      expect.objectContaining({ level: 2, costReimbursement: 2.5, introText: 'ab\nc' }),
    ]);
  });

  it('rejects costs on level 1, costs above the cap and invalid days', async () => {
    await expect(service.replace([level({ costReimbursement: 1 })])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replace([level(), level({ costReimbursement: 5.01 })])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.replace([level({ daysAfterPrevious: 0 })])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replace([level({ paymentDeadlineDays: 1.5 })])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replace([level({ name: '   ' })])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replace([])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.replace(Array.from({ length: 10 }, () => level()))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.replaceForTenant).not.toHaveBeenCalled();
  });

  it('resets to the defaults', async () => {
    await expect(service.reset()).resolves.toMatchObject({ defaults: true });
    expect(repository.deleteForTenant).toHaveBeenCalled();
  });

  it('cleans blank texts to null', () => {
    expect(cleanDunningText('  \n ', 10)).toBeNull();
    expect(cleanDunningText('abcdef', 3)).toBe('abc');
  });

  it('ships the built-in levels in English with German translations', async () => {
    const view = await service.view();

    expect(view.levels.map((l) => l.name)).toEqual(['Payment reminder', 'Dunning notice', 'Final notice']);
    expect(view.levels.map((l) => l.translations?.['de']?.name)).toEqual([
      'Zahlungserinnerung',
      'Mahnung',
      'Letzte Mahnung',
    ]);
    expect(view.levels.every((l) => !!l.translations?.['de']?.introText && !!l.translations?.['de']?.closingText)).toBe(
      true,
    );
    // The view is a copy: callers cannot change the built-in translations.
    Object.assign(view.levels[0].translations?.['de'] ?? {}, { name: 'x' });
    expect(DEFAULT_DUNNING_LEVELS[0].translations?.['de']?.name).toBe('Zahlungserinnerung');
  });

  it('maps the translations of tenant rows', async () => {
    repository.findForTenant.mockResolvedValue([
      {
        level: 1,
        name: 'A',
        daysAfterPrevious: 3,
        paymentDeadlineDays: 5,
        costReimbursement: '0',
        introText: null,
        closingText: null,
        translations: { de: { name: 'B' } },
      },
    ]);

    await expect(service.view()).resolves.toMatchObject({ levels: [{ translations: { de: { name: 'B' } } }] });
  });

  it('picks the texts of a language field by field and falls back to the plain texts', () => {
    const definition = {
      name: 'Reminder',
      introText: 'Intro',
      closingText: 'Closing',
      translations: { de: { name: 'Erinnerung', introText: '  ', closingText: null } },
    };

    expect(localizeDunningLevel(definition, 'de')).toEqual({
      name: 'Erinnerung',
      introText: 'Intro',
      closingText: 'Closing',
    });
    expect(localizeDunningLevel(definition, 'en')).toEqual({
      name: 'Reminder',
      introText: 'Intro',
      closingText: 'Closing',
    });
    expect(localizeDunningLevel({ ...definition, translations: null }, 'de').name).toBe('Reminder');
  });

  it('cleans translations and drops empty languages', async () => {
    await service.replace([
      level({
        translations: { de: { name: ' Erinnerung\n', introText: 'a\u0007b', closingText: '' }, en: { name: ' ' } },
      }),
      level({ translations: { de: { name: '', introText: null } } }),
    ]);

    expect(repository.replaceForTenant).toHaveBeenCalledWith([
      expect.objectContaining({
        translations: { de: { name: 'Erinnerung', introText: 'ab', closingText: null } },
      }),
      expect.objectContaining({ translations: null }),
    ]);
  });

  it('refuses translations in unknown languages', async () => {
    await expect(service.replace([level({ translations: { fr: { name: 'Rappel' } } })])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.replace([level({ translations: ['de'] })])).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.replaceForTenant).not.toHaveBeenCalled();
  });
});
