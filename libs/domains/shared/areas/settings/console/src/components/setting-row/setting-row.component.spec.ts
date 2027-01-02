import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { createTestSetting } from '../../testing/settings.testing';
import { SettingControlComponent } from '../setting-control/setting-control.component';

import { SettingRowComponent } from './setting-row.component';

describe('SettingRowComponent', () => {
  const create = (inputs: Record<string, unknown> = {}) => {
    const fixture = TestBed.createComponent(SettingRowComponent);
    const saved = jest.fn();
    const removed = jest.fn();
    const discarded = jest.fn();

    for (const [name, value] of Object.entries({ setting: createTestSetting(), ownSource: 'Tenant', ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }

    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.removed.subscribe(removed);
    fixture.componentInstance.discarded.subscribe(discarded);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const find = (id: string) => element.querySelector(`[data-testid="${id}-SMTP_HOST"]`);

    return {
      fixture,
      saved,
      removed,
      discarded,
      find,
      text: (id: string) => find(id)?.textContent?.trim(),
      button: (id: string) => find(id)?.querySelector('button') ?? null,
    };
  };

  it('shows the words of the application, otherwise the name', () => {
    const label = { title: 'SMTP host', description: 'Mail server' };

    expect(create({ label }).text('setting-row')).toMatch(/SMTP host[\s\S]*Mail server/);
    expect(create().find('setting-row')?.querySelector('label')?.textContent).toBe('SMTP_HOST');
  });

  it('says where the value comes from', () => {
    expect(create().text('setting-source')).toBe('Environment');
    expect(create().text('setting-inherited')).toBe('Default (Environment): mailhog');
    expect(create({ setting: createTestSetting({ hasOverride: true }) }).text('setting-source')).toBe('Tenant');
  });

  it('only saves a changed value, with the button or the Enter key', () => {
    const unchanged = create();
    const changed = create({ draft: { value: 'mail', version: '0' } });
    const confirm = ({ fixture }: typeof changed) =>
      fixture.debugElement.query(By.directive(SettingControlComponent)).componentInstance.confirmed.emit();

    expect(unchanged.button('setting-save')?.disabled).toBe(true);
    confirm(unchanged);
    expect(unchanged.saved).not.toHaveBeenCalled();

    changed.button('setting-save')?.click();
    confirm(changed);
    expect(changed.saved).toHaveBeenCalledTimes(2);

    changed.button('setting-discard')?.click();
    expect(changed.discarded).toHaveBeenCalled();
  });

  it('only removes an own value', () => {
    const inherited = create();
    const own = create({ setting: createTestSetting({ hasOverride: true }) });

    expect(inherited.button('setting-reset')?.disabled).toBe(true);
    own.button('setting-reset')?.click();
    expect(own.removed).toHaveBeenCalled();
  });

  it('waits while the value is being saved', () => {
    const row = create({ draft: { value: 'mail', version: '0' }, isPending: true });

    expect(row.button('setting-save')?.disabled).toBe(true);
    expect(row.button('setting-reset')?.disabled).toBe(true);
  });

  it('shows why a value was refused, and that somebody else was faster', () => {
    const row = create({
      setting: createTestSetting({ version: 'v1', value: 'other', hasOverride: true }),
      draft: { value: 'mail', version: '0' },
      error: 'invalid',
    });

    expect(row.find('setting-row')?.querySelector('[role="alert"]')?.textContent).toBe('invalid');
    expect(row.text('setting-outdated')).toContain('Your input is kept');
    expect(row.fixture.nativeElement.querySelector('input').value).not.toBe('other');
  });
});
