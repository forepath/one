import { of, throwError } from 'rxjs';

import { api, render, setup } from '../../testing/application-store-views.testing';
import { installation } from '../../testing/application-store.testing';

import { AppInstallationDetailsModalComponent } from './app-installation-details-modal.component';

describe('AppInstallationDetailsModalComponent', () => {
  beforeEach(() => setup());

  it('shows facts, settings and the history', () => {
    api['operations'].mockReturnValue(
      of([
        { id: 'op', kind: 'install', status: 'succeeded', error: null, log: null, queuedAt: '2026-12-23T00:00:00Z' },
      ]),
    );
    const row = installation({ values: { MAIL: 'a@example.com' } });
    const { page } = render(AppInstallationDetailsModalComponent, { open: true, installation: row });

    expect(page.title()).toContain('docs (');
    expect(page.facts().map(({ key }) => key)).toEqual(['version', 'swarm', 'project', 'containers', 'repository']);
    expect(page.values()).toEqual([{ key: 'MAIL', label: 'MAIL', value: 'a@example.com', mono: true }]);
    expect(page.history()).toHaveLength(1);
    expect(page.opStatus('succeeded')).toBe('Done');
  });

  it('shows secrets only on request', () => {
    const output = { key: 'PASSWORD', value: '********', secret: true };

    api['reveal'].mockReturnValue(of(installation({ outputs: [{ ...output, value: 'plain' }] })));
    const { page } = render(AppInstallationDetailsModalComponent, {
      open: true,
      installation: installation({ outputs: [output] }),
    });

    expect([page.outputs()[0].value, page.revealed()]).toEqual(['********', false]);
    page.reveal();
    expect([page.outputs()[0].value, page.revealed()]).toEqual(['plain', true]);
  });

  it('says why secrets cannot be shown, and lives without the history', () => {
    api['operations'].mockReturnValue(throwError(() => ({ status: 500 })));
    api['reveal'].mockReturnValue(throwError(() => ({ error: { message: 'not allowed' } })));
    const { page } = render(AppInstallationDetailsModalComponent, { open: true, installation: installation() });

    page.reveal();
    expect([page.history(), page.error(), page.revealed()]).toEqual([[], 'not allowed', false]);
  });
});
