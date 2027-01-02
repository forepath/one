import { throwError } from 'rxjs';

import { api, inDocument, render, setup } from '../../testing/application-store-views.testing';
import { installation, withEntry } from '../../testing/application-store.testing';

import { AppWebEntryModalComponent } from './app-web-entry-modal.component';

describe('AppWebEntryModalComponent', () => {
  beforeEach(() => setup());

  it('says what happens to each web address', () => {
    const overview = withEntry();

    overview.webEntry.hostnames = [
      { installationId: 'a', installationName: 'docs', endpoint: 'web', kind: 'custom', fqdn: 'docs.example.com' },
      { installationId: 'b', installationName: 'chat', endpoint: 'web', kind: 'dns', fqdn: 'chat.example.com' },
    ];
    overview.installations = [
      installation({ id: 'a', pendingOperation: { id: 'op', kind: 'install', status: 'running', settling: true } }),
    ];
    overview.entryOptions[1].problem = null;
    const { page, fixture } = render(AppWebEntryModalComponent, { open: true, overview });
    const rows = () =>
      [...document.body.querySelectorAll('[data-testid="app-web-entry-hostname"]')].map((row) => row.textContent);

    fixture.detectChanges();
    expect(rows()[0]).not.toContain('Not reachable');
    page.save();
    expect(api['setWebEntry']).not.toHaveBeenCalled();
    expect(inDocument('app-web-entry-settling')).toBeNull();
    page.selected.set('item-2');
    fixture.detectChanges();
    expect(inDocument('app-web-entry-settling')?.textContent).toContain('docs');
    expect(rows()[0]).toContain('Not reachable until you point');
    expect(rows()[1]).toContain('Stays the same');
    page.save();
    expect(api['setWebEntry']).toHaveBeenCalledWith('swarm-1', ['item-2'], false);
    expect(page.open()).toBe(false);
  });

  it('keeps the dialog open with the reason', () => {
    api['setWebEntry'].mockReturnValue(throwError(() => ({ error: { code: 'APP_STORE_INSTALLATION_BUSY' } })));
    const { page } = render(AppWebEntryModalComponent, { open: true, overview: withEntry() });

    page.selected.set('item-2');
    page.save();
    expect(page.error()).toContain('being changed right now');
    expect([page.open(), page.busy()]).toEqual([true, false]);
  });

  it('still lists the current server when it left the swarm', () => {
    const { page } = render(AppWebEntryModalComponent, { open: true, overview: withEntry({ entryOptions: [] }) });

    expect(page.options().map(({ itemId }) => itemId)).toEqual(['item-1']);
  });
});
