import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { ScriptsEventsService } from './scripts-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('ScriptsEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: ScriptsEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new ScriptsEventsService(createEvents(dispatcher));
    });

    it('publishes scripts without templates, environment variables or default values', () => {
      publisher.publishScript('script.updated', {
        id: 'script-1',
        key: 'agenstra-controller',
        name: 'Agenstra Controller',
        provisioningMode: 'module',
        isActive: true,
        isIntegrated: true,
        moduleKey: 'agenstra-controller',
        userDataTemplate: 'echo secret',
        dockerComposeTemplate: 'secret: yes',
        envDefaultValues: { PASSWORD: 'secret' },
        environmentVariables: [{ key: 'SECRET_KEY' }],
      } as never);

      expect(last().type).toBe('script.updated');
      expect(Object.keys(last().data).sort()).toEqual(
        ['id', 'integrated', 'isActive', 'key', 'moduleKey', 'name', 'provisioningMode'].sort(),
      );
      expect(JSON.stringify(last())).not.toMatch(/secret|SECRET/);
    });
  });
});
