import { TestBed } from '@angular/core/testing';

import { SettingsEnumTypeaheadComponent } from './settings-enum-typeahead.component';

describe('SettingsEnumTypeaheadComponent', () => {
  function render(value: string) {
    TestBed.configureTestingModule({ imports: [SettingsEnumTypeaheadComponent] });
    const fixture = TestBed.createComponent(SettingsEnumTypeaheadComponent);

    fixture.componentRef.setInput('inputId', 'setting-CURRENCY');
    fixture.componentRef.setInput('options', ['CHF', 'EUR', 'USD']);
    fixture.componentRef.setInput('optionLabel', (option: string) => (option === 'USD' ? 'USD US Dollar' : option));
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('shows the label of the value and searches by value or label', () => {
    const component = render('USD');

    expect(component.displayText()).toBe('USD US Dollar');

    component.onQuery('dollar');
    expect(component.matches().map((option) => option.value)).toEqual(['USD']);

    component.onQuery('r');
    expect(component.matches().map((option) => option.value)).toEqual(['EUR', 'USD']);
  });

  it('emits the picked option and keeps an unknown stored value visible', () => {
    const component = render('XYZ');
    const emitted: string[] = [];

    component.valueChange.subscribe((value) => emitted.push(value));

    expect(component.displayText()).toBe('XYZ');

    component.pick('CHF', new Event('mousedown'));
    expect(emitted).toEqual(['CHF']);
    expect(component.editing()).toBe(false);
  });
});
