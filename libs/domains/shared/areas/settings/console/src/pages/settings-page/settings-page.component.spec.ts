import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { SettingsOverviewResponse } from '@forepath/settings-api';
import { FpcConflictDialogComponent, FpcSearchFieldComponent } from '@forepath/shared/frontend/ui-components';
import { SETTINGS_LABELS } from '@forepath/shared/frontend/util-contributor-ui';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { Subject } from 'rxjs';

import { SettingRowComponent } from '../../components/setting-row/setting-row.component';
import { SettingsLevelSwitchComponent } from '../../components/settings-level-switch/settings-level-switch.component';
import { SettingsFacade } from '../../state/settings/settings.facade';
import { createTestOverview, createTestSetting, provideMatchMedia } from '../../testing/settings.testing';
import type { SettingChange, SettingDraft } from '../../types/setting-change.types';

import { SettingsPageComponent } from './settings-page.component';

describe('SettingsPageComponent', () => {
  const live = new Subject<void>();
  const target = { level: 'global', tenantId: null };
  const create = async (overview: SettingsOverviewResponse | null = createTestOverview()) => {
    provideMatchMedia();
    const facade = {
      overview: signal(overview),
      isLoading: signal(false),
      error: signal<string | null>(null),
      drafts: signal<Record<string, SettingDraft>>({}),
      pendingKeys: signal<string[]>([]),
      settingErrors: signal<Record<string, string>>({}),
      conflict: signal<SettingChange | null>(null),
      load: jest.fn(),
      refresh: jest.fn(),
      edit: jest.fn(),
      discard: jest.fn(),
      refuse: jest.fn(),
      save: jest.fn(),
      closeConflict: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [SettingsPageComponent],
      providers: [
        { provide: SettingsFacade, useValue: facade },
        { provide: LiveConnection, useValue: { watch: () => live } },
        {
          provide: SETTINGS_LABELS,
          useValue: { categories: { email: { label: 'Email' } }, settings: { SMTP_HOST: { title: 'SMTP host' } } },
        },
      ],
    });
    const fixture = TestBed.createComponent(SettingsPageComponent);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const rows = () =>
      fixture.debugElement
        .queryAll(By.directive(SettingRowComponent))
        .map(({ componentInstance }) => componentInstance as SettingRowComponent);
    const dialog = fixture.debugElement.query(By.directive(FpcConflictDialogComponent))
      .componentInstance as FpcConflictDialogComponent;

    return { fixture, facade, rows, dialog };
  };

  it('loads the level that the server chooses, and again in the background after a change', async () => {
    const { facade } = await create();

    expect(facade.load.mock.calls).toEqual([[null]]);
    live.next();
    expect(facade.refresh).toHaveBeenCalledTimes(1);
    expect(facade.load).toHaveBeenCalledTimes(1);
  });

  it('shows the settings, and only those that fit the search', async () => {
    const { fixture, rows } = await create();

    expect(rows().map((row) => [row.setting().key, row.ownSource()])).toEqual([
      ['SMTP_HOST', 'All tenants'],
      ['SMTP_PASSWORD', 'All tenants'],
      ['SMTP_PORT', 'All tenants'],
    ]);

    fixture.debugElement.query(By.directive(FpcSearchFieldComponent)).triggerEventHandler('ngModelChange', 'smtp host');
    fixture.detectChanges();
    expect(rows().map((row) => row.setting().key)).toEqual(['SMTP_HOST']);
  });

  it('calls the own value an override in products without tenants', async () => {
    expect((await create(createTestOverview({ homeTenantId: null }))).rows()[0].ownSource()).toBe('Override');
  });

  it('reloads the shown level and switches to another one', async () => {
    const { fixture, facade } = await create(createTestOverview({ level: 'tenant', tenantId: 'acme' }));

    fixture.nativeElement.querySelector('[data-testid="settings-reload"] button').click();
    expect(facade.load).toHaveBeenLastCalledWith({ level: 'tenant', tenantId: 'acme' });

    fixture.debugElement
      .query(By.directive(SettingsLevelSwitchComponent))
      .componentInstance.selected.emit({ level: 'global' });
    expect(facade.load).toHaveBeenLastCalledWith({ level: 'global' });
  });

  it('remembers the version from the start of the typing, and saves with it', async () => {
    const { fixture, facade, rows } = await create();
    const row = rows()[2];

    row.edited.emit('25');
    expect(facade.edit).toHaveBeenLastCalledWith('SMTP_PORT', { value: '25', version: 'v1' });

    facade.drafts.set({ SMTP_PORT: { value: '25', version: 'v1' } });
    facade.overview.set(
      createTestOverview({ settings: [createTestSetting({ key: 'SMTP_PORT', value: '1', version: 'v2' })] }),
    );
    fixture.detectChanges();
    rows()[0].edited.emit('255');
    expect(facade.edit).toHaveBeenLastCalledWith('SMTP_PORT', { value: '255', version: 'v1' });

    rows()[0].saved.emit();
    expect(facade.save).toHaveBeenLastCalledWith({ key: 'SMTP_PORT', value: '25', version: 'v1', target });
  });

  it('removes a value in the version that is shown', async () => {
    const { facade, rows } = await create();

    rows()[2].removed.emit();
    expect(facade.save).toHaveBeenLastCalledWith({ key: 'SMTP_PORT', value: null, version: 'v1', target });
  });

  describe('when somebody else was faster', () => {
    const conflict = (value: string | null): SettingChange => ({
      key: 'SMTP_PORT',
      value,
      version: '0',
      target: { level: 'global' },
    });
    const refuse = async (value: string | null) => {
      const page = await create();

      page.facade.conflict.set(conflict(value));
      page.fixture.detectChanges();

      return page;
    };

    it('shows both values', async () => {
      expect((await create()).dialog.rows()).toBeNull();
      TestBed.resetTestingModule();

      expect((await refuse('25')).dialog.rows()).toEqual([
        { field: 'SMTP_PORT', label: 'SMTP_PORT', mine: '25', current: '2525', isMine: true },
      ]);
    });

    it('puts the input on top of the saved value', async () => {
      const { facade, dialog } = await refuse('25');

      dialog.applied.emit();
      expect(facade.edit).toHaveBeenCalledWith('SMTP_PORT', { value: '25', version: 'v1' });
      expect(facade.save).not.toHaveBeenCalled();
      expect(facade.closeConflict).toHaveBeenCalled();
    });

    it('removes the value that the person has seen now', async () => {
      const { facade, dialog } = await refuse(null);

      expect(dialog.rows()?.[0].mine).toBe('Reset to default');
      dialog.applied.emit();
      expect(facade.save).toHaveBeenCalledWith({ key: 'SMTP_PORT', value: null, version: 'v1', target });
    });

    it('forgets the input, or goes back to it', async () => {
      const { facade, dialog } = await refuse('25');

      dialog.closed.emit();
      expect(facade.discard).not.toHaveBeenCalled();
      dialog.discarded.emit();
      expect(facade.discard).toHaveBeenCalledWith('SMTP_PORT');
    });
  });
});
