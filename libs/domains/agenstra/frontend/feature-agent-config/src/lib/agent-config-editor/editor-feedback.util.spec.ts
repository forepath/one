import { signal } from '@angular/core';

import { reportAgentConfigActionError, reportAgentConfigSaved } from './editor-feedback.util';

describe('agent config editor feedback', () => {
  const notify = { error: jest.fn(), success: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  it('toasts action failures on the page and keeps no inline error', () => {
    const inline = signal<string | null>('old');

    reportAgentConfigActionError('page', 'Failed to save configuration', notify, inline);

    expect(notify.error).toHaveBeenCalledWith('Failed to save configuration');
    expect(inline()).toBeNull();
  });

  it('keeps action failures inline in an open modal', () => {
    const inline = signal<string | null>(null);

    reportAgentConfigActionError('modal', 'Failed to save configuration', notify, inline);

    expect(notify.error).not.toHaveBeenCalled();
    expect(inline()).toBe('Failed to save configuration');
  });

  it('toasts a saved configuration only on the page', () => {
    reportAgentConfigSaved('modal', 'Configuration saved.', notify);
    expect(notify.success).not.toHaveBeenCalled();

    reportAgentConfigSaved('page', 'Configuration saved.', notify);
    expect(notify.success).toHaveBeenCalledWith('Configuration saved.');
  });
});
