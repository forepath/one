import { listInstalledAssistants, registerInstalledAssistant } from './installed-assistants.utils';

describe('installed assistants', () => {
  it('are the stored name until the contributors are registered', () => {
    expect(listInstalledAssistants()).toEqual(['opencode']);
  });

  it('are those of the contributors afterwards', () => {
    registerInstalledAssistant('acme');
    registerInstalledAssistant('beta');
    registerInstalledAssistant('acme');

    expect(listInstalledAssistants()).toEqual(['acme', 'beta']);
  });
});
