import { render, setup } from '../../testing/application-store-views.testing';
import { swarmOverview } from '../../testing/application-store.testing';

import { AppEntryServerSelectComponent } from './app-entry-server-select.component';

describe('AppEntryServerSelectComponent', () => {
  beforeEach(() => setup());

  it('shows servers that cannot be chosen with the reason', () => {
    const { el } = render(AppEntryServerSelectComponent, { options: swarmOverview().entryOptions });
    const options = [...el.querySelectorAll('option')].map(({ textContent, disabled }) => [
      textContent?.trim(),
      disabled,
    ]);

    expect(options).toEqual([
      ['Choose a server', true],
      ['web-1', false],
      ['web-2 (without the Application Store)', true],
    ]);
  });
});
