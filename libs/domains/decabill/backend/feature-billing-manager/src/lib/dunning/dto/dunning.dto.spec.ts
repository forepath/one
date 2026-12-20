import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateDunningLevelsDto } from './dunning.dto';

/** Same options as the application's global ValidationPipe. */
async function errorsOf(body: unknown): Promise<string[]> {
  const errors = await validate(plainToInstance(UpdateDunningLevelsDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const messages: string[] = [];
  const collect = (list: typeof errors, path: string) => {
    for (const error of list) {
      const at = path ? `${path}.${error.property}` : error.property;

      Object.values(error.constraints ?? {}).forEach((message) => messages.push(`${at}: ${message}`));
      collect(error.children ?? [], at);
    }
  };

  collect(errors, '');

  return messages;
}

describe('UpdateDunningLevelsDto translations', () => {
  const level = (translations: unknown) => ({
    levels: [{ name: 'Reminder', daysAfterPrevious: 7, paymentDeadlineDays: 10, translations }],
  });

  it('accepts texts per known language and no translations at all', async () => {
    await expect(
      errorsOf(level({ de: { name: 'Erinnerung', introText: 'Bitte zahlen Sie.', closingText: null } })),
    ).resolves.toEqual([]);
    await expect(errorsOf(level(undefined))).resolves.toEqual([]);
    await expect(errorsOf(level(null))).resolves.toEqual([]);
  });

  it('refuses unknown languages and unknown fields', async () => {
    await expect(errorsOf(level({ fr: { name: 'Rappel' } }))).resolves.toEqual([
      expect.stringContaining('levels.0.translations.fr'),
    ]);
    await expect(errorsOf(level({ de: { title: 'x' } }))).resolves.toEqual([
      expect.stringContaining('levels.0.translations.de.title'),
    ]);
  });

  it('applies the length limits of the plain fields', async () => {
    const errors = await errorsOf(level({ de: { name: 'x'.repeat(101), introText: 'y'.repeat(2001) } }));

    expect(errors).toEqual([
      expect.stringContaining('translations.de.name'),
      expect.stringContaining('translations.de.introText'),
    ]);
    await expect(errorsOf(level({ de: { name: 'x'.repeat(100), closingText: 'y'.repeat(2000) } }))).resolves.toEqual(
      [],
    );
  });

  it('refuses non-object translations', async () => {
    await expect(errorsOf(level('de'))).resolves.not.toEqual([]);
    await expect(errorsOf(level({ de: 'Erinnerung' }))).resolves.not.toEqual([]);
  });
});
