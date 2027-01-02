import type { Registration } from '@forepath/shared/backend/util-contributors';

import { aiAssistant, chatFilter } from './assistant.contributions';

const registration = { key: 'acme' } as Registration;

describe('aiAssistant', () => {
  const problemOf = (assistant: object) => aiAssistant.validate?.(assistant as never, registration);

  it('needs the key of its contributor, a name, an image and messages', () => {
    const named = { getType: () => 'acme', getDisplayName: () => 'Acme' };

    expect(problemOf({})).toBe('its type "undefined" is not "acme"');
    expect(problemOf({ getType: () => 'acme' })).toBe('the assistant has no name');
    expect(problemOf(named)).toBe('the assistant names no image for its containers');
    expect(problemOf({ ...named, getDockerImage: () => 'acme:1' })).toBe('the assistant cannot receive messages');
    expect(problemOf({ ...named, getDockerImage: () => 'acme:1', sendMessage: () => undefined })).toBeNull();
  });
});

describe('chatFilter', () => {
  const problemOf = (filter: object) => chatFilter.validate?.(filter as never, registration);

  it('needs a type that belongs to its contributor, a direction and a check', () => {
    const typed = { getType: () => 'acme-incoming' };

    expect(problemOf({})).toBe('its type "undefined" does not start with "acme"');
    expect(problemOf({ getType: () => 'acmes' })).toBe('its type "acmes" does not start with "acme"');
    expect(problemOf(typed)).toBe('the filter has no direction');
    expect(problemOf({ ...typed, getDirection: () => 'incoming' })).toBe('it cannot filter messages');
    expect(problemOf({ getType: () => 'acme', getDirection: () => 'incoming', filter: () => null })).toBeNull();
  });
});
