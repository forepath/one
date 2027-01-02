import { APP_INSTALLATION_FAILED_EMAIL } from '../constants/application-store-emails.constants';
import { APP_OPERATION_KINDS } from '../constants/application-store.constants';

import { toFailureEmail } from './app-store-emails.utils';

const names = { appTitle: 'Shop', installationName: 'shop', serviceName: 'web-1' };
const contextOf = (operation: string, inSwarm = false) =>
  toFailureEmail('user', { ...names, operation, inSwarm }).context;

describe('toFailureEmail', () => {
  it('names the change with a text of the add-on', () => {
    expect(toFailureEmail('user', { ...names, operation: 'update', inSwarm: false })).toEqual({
      userId: 'user',
      context: { ...names, operationText: 'email.appInstallationFailed.operation.update' },
    });

    for (const kind of APP_OPERATION_KINDS)
      for (const language of ['en', 'de'] as const)
        expect(APP_INSTALLATION_FAILED_EMAIL.messages[language]).toHaveProperty([
          contextOf(kind)['operationText'] as string,
        ]);
  });

  it('tells problems of what ran apart from changes that failed', () => {
    expect(contextOf('status', true)).toMatchObject({ hasProblem: true, inSwarm: true });
    expect(contextOf('install')).not.toHaveProperty('hasProblem');
    expect(contextOf('install')).not.toHaveProperty('inSwarm');
  });

  it('has the same texts in both languages', () => {
    const { en, de } = APP_INSTALLATION_FAILED_EMAIL.messages;

    expect(Object.keys(de)).toEqual(Object.keys(en));
  });
});
