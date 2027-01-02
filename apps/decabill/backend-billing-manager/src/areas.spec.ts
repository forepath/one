import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BILLING_JOBS, checkDecabillRegistrations } from '@forepath/decabill/backend';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';
import { typeormConfig } from './typeorm.config';

describe('AREAS', () => {
  const set = checkDecabillRegistrations([...AREAS, ...CONTRIBUTORS]);

  it('fit together with the contributors', () => {
    expect(set.leftOut).toEqual([]);
    expect(AREAS.map(({ key, kind }) => `${kind} ${key}`)).toEqual(['area files', 'area signing']);
  });

  it('bring their tables along', () => {
    expect(typeormConfig.entities).toEqual(expect.arrayContaining(AREAS.flatMap(({ entities = [] }) => entities)));
  });

  it('keep the names of their settings, which are stored at customers', () => {
    expect(
      AREAS.flatMap(({ settings = [] }) => ('definitions' in settings ? settings.definitions : settings)).map(
        ({ key, category, type, scope, min, max, defaultValue, restartRequired }) =>
          [key, category, type, scope, min, max, defaultValue, restartRequired].filter(Boolean).join(' '),
      ),
    ).toEqual([
      'STORED_FILES_BACKFILL_INTERVAL background_jobs duration global 300000 true',
      'DOCUMENT_PLATFORM_KEY_ROTATION_DAYS documents integer tenant 30 3650 365',
      'DOCUMENT_SIGNER_KEY_VALIDITY_DAYS documents integer tenant 30 3650 730',
    ]);
  });

  it('do not use the name of a job twice', () => {
    const names = [...BILLING_JOBS, ...AREAS.flatMap(({ queueJobs = [] }) => queueJobs)].map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('stored-files.backfill');
  });

  it('name their webhook events in the API description', () => {
    const spec = readFileSync(
      join(__dirname, '../../../../libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml'),
      'utf8',
    );
    const [, documented] = /\n {4}DecabillWebhookEventType:\n([\s\S]*?)\n {4}\w+:/.exec(spec) ?? [];
    const events = AREAS.flatMap(({ events = [] }) => events)
      .filter(({ webhook }) => webhook)
      .map(({ type }) => type);

    expect(events).toEqual(['file.created']);
    expect(events.filter((type) => !documented?.includes(`- ${type}\n`))).toEqual([]);
  });
});
