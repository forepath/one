import type { Registration } from '@forepath/shared/backend/util-contributors';

import { assistantConfiguration, browserPage, searchRecords } from './configuration.contributions';

const registration = { key: 'acme' } as Registration;

describe('assistantConfiguration', () => {
  const problemOf = (provider: object) => assistantConfiguration.validate?.(provider as never, registration);

  it('needs the key of its contributor, names of tables and a policy', () => {
    const typed = { getType: () => 'acme', syncTables: ['acme_targets'] };

    expect(problemOf({})).toBe('its type "undefined" is not "acme"');
    expect(problemOf({ ...typed, syncTables: ['x; DROP TABLE y'] })).toBe(
      '"x; DROP TABLE y" is not the name of a table',
    );
    expect(problemOf(typed)).toBe('it builds no policy for environments');
    expect(problemOf({ ...typed, buildPlatformPolicy: () => undefined })).toBeNull();
  });
});

describe('searchRecords', () => {
  const problemOf = (records: object) => searchRecords.validate?.(records as never, registration);

  it('needs a name that starts with its contributor, and documents', () => {
    expect(problemOf({})).toBe('its name "undefined" does not start with "acme-"');
    expect(problemOf({ entityType: 'tickets' })).toBe('its name "tickets" does not start with "acme-"');
    expect(problemOf({ entityType: 'acme-Models' })).toBe('its name "acme-Models" does not start with "acme-"');
    expect(problemOf({ entityType: 'acme-models' })).toBe('it lists no documents');
    expect(problemOf({ entityType: 'acme-models', listDocuments: () => [] })).toBeNull();
  });
});

describe('browserPage', () => {
  const problemOf = (path: string) => browserPage.validate?.({ path }, registration);

  it('needs a path with the key of its contributor', () => {
    expect(problemOf('/acme')).toBe('"/acme" is not a path');
    expect(problemOf('acme/*rest')).toBe('"acme/*rest" is not a path');
    expect(problemOf('users/callback')).toBe('its path "users/callback" does not contain "acme"');
    expect(problemOf('clients/:id/acme/callback')).toBeNull();
  });
});
