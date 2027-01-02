import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { SettingStateView } from '@forepath/settings-api';

import { createTestSetting } from '../../testing/settings.testing';
import { SettingImageComponent } from '../setting-image/setting-image.component';
import { SettingsEnumTypeaheadComponent } from '../settings-enum-typeahead/settings-enum-typeahead.component';

import { SettingControlComponent } from './setting-control.component';

describe('SettingControlComponent', () => {
  const create = async (setting: Partial<SettingStateView>, value = '') => {
    const fixture = TestBed.createComponent(SettingControlComponent);
    const edited = jest.fn();

    fixture.componentRef.setInput('setting', createTestSetting(setting));
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('label', { title: 'A', optionLabel: (option: string) => `${option} label` });
    fixture.componentInstance.edited.subscribe(edited);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return { fixture, edited, element: fixture.nativeElement as HTMLElement };
  };
  const type = (element: HTMLElement, selector: string, value: string) => {
    const field = element.querySelector(selector) as HTMLInputElement;

    field.value = value;
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input'));
  };

  it('passes on what somebody types, and the Enter key', async () => {
    const { fixture, element, edited } = await create({}, 'mailhog');
    const confirmed = jest.fn();

    fixture.componentInstance.confirmed.subscribe(confirmed);
    expect(element.querySelector('input')?.value).toBe('mailhog');

    type(element, 'input', 'mail');
    element.querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(edited).toHaveBeenLastCalledWith('mail');
    expect(confirmed).toHaveBeenCalled();
  });

  it('sets the limits of numbers', async () => {
    const { element } = await create({ type: 'integer', min: 1, max: 9 }, '5');
    const field = element.querySelector('input');

    expect([field?.type, field?.min, field?.max, field?.step]).toEqual(['number', '1', '9', '1']);
  });

  it('never shows a secret and says whether there is one', async () => {
    const { element } = await create({ type: 'secret', sensitive: true, hasOverride: true });

    expect(element.querySelector('input')?.type).toBe('password');
    expect(element.querySelector('input')?.placeholder).toContain('Configured');
  });

  it('offers the options, and keeps a value that is none of them any more', async () => {
    const { element, edited } = await create({ type: 'enum', options: ['a', 'b'] }, 'old');

    expect([...element.querySelectorAll('option')].map((option) => option.textContent?.trim())).toEqual([
      'old label',
      'a label',
      'b label',
    ]);
    type(element, 'select', 'b');
    expect(edited).toHaveBeenLastCalledWith('b');
  });

  it('makes long lists searchable', async () => {
    const options = Array.from({ length: 21 }, (_, index) => `C${index}`);
    const { fixture, edited } = await create({ type: 'enum', options }, 'C1');

    fixture.debugElement.query(By.directive(SettingsEnumTypeaheadComponent)).componentInstance.valueChange.emit('C20');
    expect(edited).toHaveBeenLastCalledWith('C20');
  });

  it.each([
    ['#1D4ED8', '#1d4ed8'],
    ['', '#32a852'],
  ])('shows a valid color for "%s"', async (value, shown) => {
    const { element, edited } = await create({ type: 'color', defaultValue: '#32a852' }, value);

    expect(element.querySelector<HTMLInputElement>('input[type="color"]')?.value).toBe(shown);
    type(element, 'input[type="color"]', '#ff0000');
    expect(edited).toHaveBeenLastCalledWith('#ff0000');
  });

  it('has fields for texts, switches and images', async () => {
    expect((await create({ type: 'text' })).element.querySelector('textarea')).not.toBeNull();
    expect((await create({ type: 'boolean' }, 'true')).element.querySelector('select')?.value).toBe('true');

    const { fixture } = await create({ type: 'image' });
    const refused = jest.fn();

    fixture.componentInstance.refused.subscribe(refused);
    fixture.debugElement.query(By.directive(SettingImageComponent)).componentInstance.refused.emit('too large');
    expect(refused).toHaveBeenCalledWith('too large');
  });
});
