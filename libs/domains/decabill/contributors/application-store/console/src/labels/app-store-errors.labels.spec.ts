import { installation } from '../testing/application-store.testing';

import { installationReason, operationReason } from './app-installation.labels';
import { appStoreErrorMessage } from './app-store-errors.labels';

describe('application store errors', () => {
  it('explains errors of swarms', () => {
    const text = (error: unknown) => appStoreErrorMessage({ error });

    expect(text({ code: 'APP_STORE_SWARM_ENTRY_INVALID', problem: 'no_address', message: 'x' })).toContain(
      'without a public IPv4 address',
    );
    expect(
      text({
        code: 'APP_STORE_SWARM_ENTRY_NAMES',
        hostnames: [{ installationName: 'docs', fqdn: 'docs.example.com', reason: 'taken' }],
      }),
    ).toContain('docs.example.com (docs): taken');
    expect(text({ code: 'CONTAINER_SWARM_PORT_IN_USE', message: 'Port 80 is used' })).toBe('Port 80 is used');
  });

  it('translates reasons by code and falls back to the sentence of the API', () => {
    const names = (reasonCode?: string) =>
      appStoreErrorMessage({
        error: {
          code: 'APP_STORE_SWARM_ENTRY_NAMES',
          hostnames: [{ installationName: 'docs', fqdn: 'docs.example.com', reason: 'server text', reasonCode }],
        },
      });
    const row = (statusCode: unknown, statusMessage: string | null = 'server text') =>
      installationReason(installation({ statusCode: statusCode as never, statusMessage, containerCount: 3 }));

    expect(names('no_hostname')).toContain('the new server has no hostname');
    expect(names('new_code')).toContain('server text');
    expect(row('waiting_swarm')).toEqual({ text: 'Waits until the swarm runs.', detail: 'server text' });
    expect(row('services_missing', null)).toEqual({ text: 'Only 1 of 3 containers run.', detail: null });
    expect(row('new_code')).toEqual({ text: 'server text', detail: null });
    expect(row(undefined)).toEqual({ text: 'server text', detail: null });
    expect(row(null, null)).toBeNull();
    expect(operationReason({ error: null, errorCode: 'replaced' })?.text).toContain('newer change');
  });

  it('lists what the API says about each field', () => {
    const text = (error: unknown) => appStoreErrorMessage({ error });

    expect(
      text({
        issues: [
          { key: 'ports.db', message: 'taken' },
          { key: 'name', message: 'used' },
        ],
      }),
    ).toBe('ports.db: taken\nname: used');
    expect(text({ message: ['a', 'b'] })).toBe('a\nb');
    expect(text(null)).toContain('Please try again');
  });
});
