import { TestBed } from '@angular/core/testing';

import { consoleOutputLanguage, OutputLanguageFieldComponent } from './output-language-field.component';

describe('OutputLanguageFieldComponent', () => {
  function render(value: string | null) {
    const fixture = TestBed.createComponent(OutputLanguageFieldComponent);

    fixture.componentRef.setInput('controlId', 'lang');
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();

    return fixture;
  }

  it('offers the default language and every output language', () => {
    const element = render(null).nativeElement as HTMLElement;
    const values = Array.from(element.querySelectorAll('option')).map((option) => option.value);

    expect(values).toEqual(['', 'en', 'de']);
  });

  it('maps the empty choice to null', () => {
    const fixture = render('de');

    fixture.componentInstance.onChange('');
    expect(fixture.componentInstance.value()).toBeNull();

    fixture.componentInstance.onChange('en');
    expect(fixture.componentInstance.value()).toBe('en');
  });

  it('derives the prefill from the console locale', () => {
    const localize = globalThis as { $localize?: { locale?: string } };
    const previous = localize.$localize;

    localize.$localize = { ...(previous ?? {}), locale: 'de' } as typeof previous;
    expect(consoleOutputLanguage()).toBe('de');

    localize.$localize = { ...(previous ?? {}), locale: 'fr-FR' } as typeof previous;
    expect(consoleOutputLanguage()).toBe('en');

    localize.$localize = previous;
  });
});
