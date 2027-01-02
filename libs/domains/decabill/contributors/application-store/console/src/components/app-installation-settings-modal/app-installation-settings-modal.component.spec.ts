import { of, throwError } from 'rxjs';

import { api, inDocument, render, settle, setup } from '../../testing/application-store-views.testing';
import { installation, QUESTION, template, withEntry } from '../../testing/application-store.testing';

import { AppInstallationSettingsModalComponent } from './app-installation-settings-modal.component';

describe('AppInstallationSettingsModalComponent', () => {
  beforeEach(() => setup());

  it('offers the settings of the new version while an update waits for its containers', () => {
    const row = installation({
      status: 'updating',
      pendingOperation: { id: 'op', kind: 'update', status: 'running', settling: true },
    });

    api['operations'].mockReturnValue(of([{ id: 'op', params: { targetVersion: '2.0.0' } }]));
    api['template'].mockReturnValue(of(template({ version: '2.0.0' })));
    const { page, fixture } = render(AppInstallationSettingsModalComponent, {
      open: true,
      installation: row,
      overview: withEntry(),
    });

    fixture.detectChanges();
    expect(api['template'].mock.calls[0][2]).toBe('2.0.0');
    expect(page.bindings.http).toHaveProperty('web');
    expect(inDocument('app-installation-settings-settling')).not.toBeNull();
    page.save();
    expect(api['change']).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });

  it('saves settings after the questions about volumes', async () => {
    api['change'].mockReturnValueOnce(throwError(() => QUESTION));
    const { page } = render(AppInstallationSettingsModalComponent, {
      open: true,
      installation: installation(),
      overview: withEntry(),
    });

    expect(page.hostOptions()?.networks?.[0].name).toBe('swarm-shared');
    page.save();
    await settle();
    expect(page.questions.current()).not.toBeNull();
    page.volumesQuestion()?.confirm([{ key: 'db', startEmpty: true }]);
    expect(api['change'].mock.calls[1][0]).toEqual({ swarmId: 'swarm-1' });
    expect(api['change'].mock.calls[1][2].volumes).toEqual([{ key: 'db', startEmpty: true }]);
    expect(page.open()).toBe(false);
  });

  it('sends only what was changed, and shows why it was refused', () => {
    const row = installation({ values: { MAIL: 'a@example.com', NAME: 'docs' } });

    api['change'].mockReturnValue(throwError(() => ({ error: { message: 'not possible' } })));
    const { page } = render(AppInstallationSettingsModalComponent, {
      open: true,
      installation: row,
      overview: withEntry(),
    });

    page.values['MAIL'] = 'b@example.com';
    page.regenerate.push('SECRET');
    page.save();
    expect(api['change'].mock.calls[0][2]).toMatchObject({
      values: { MAIL: 'b@example.com' },
      regenerate: ['SECRET'],
    });
    expect([page.error(), page.busy(), page.open()]).toEqual(['not possible', false, true]);
  });
});
