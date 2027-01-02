import { TestBed } from '@angular/core/testing';
import type { DocumentSigningField } from '@decabill/documents-api';

import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';
import type { SigningFieldValues } from '../../types/signing-fields.types';

import { SigningViewerComponent } from './signing-viewer.component';

describe('SigningViewerComponent', () => {
  const field = (key: string, type: DocumentSigningField['type'], own = true, value: string | null = null) =>
    ({
      key,
      type,
      roleKey: own ? 'client' : 'provider',
      required: true,
      areas: [{ page: 1, x: 0.1, y: 0.2, w: 0.3, h: 0.1 }],
      value,
      own,
    }) as DocumentSigningField;
  const empty: SigningFieldValues = { text: {}, checked: {}, signatureImage: null, initialsImage: null, location: '' };

  function create(values: Partial<SigningFieldValues> = {}) {
    const page = { getViewport: () => ({ width: 595, height: 842 }), render: () => ({ promise: Promise.resolve() }) };

    TestBed.configureTestingModule({
      providers: [
        {
          provide: PdfPagesFacade,
          useValue: { open: async () => ({ numPages: 1, getPage: async () => page, destroy: async () => undefined }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(SigningViewerComponent);

    fixture.componentRef.setInput('content', null);
    fixture.componentRef.setInput('fields', [field('sig', 'signature'), field('other', 'text', false)]);
    fixture.componentRef.setInput('values', { ...empty, ...values });
    fixture.componentRef.setInput('roleNames', new Map([['provider', 'Acme']]));
    fixture.componentRef.setInput('canSign', true);
    fixture.detectChanges();

    return fixture;
  }

  it('says that the document is loading or could not be loaded', () => {
    const fixture = create();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('Loading the PDF');
    fixture.componentRef.setInput('contentError', true);
    fixture.detectChanges();
    expect(element.textContent).toContain('could not be loaded');
  });

  it('places the fields on their pages', () => {
    const component = create().componentInstance;

    expect(component.fieldsOnPage(1).map(({ field: { key } }) => key)).toEqual(['sig', 'other']);
    expect(component.fieldsOnPage(2)).toEqual([]);
  });

  it('shows the values of own fields', () => {
    const component = create({
      text: { name: ' Ada ' },
      location: 'Berlin',
      signatureImage: 'data:a',
    }).componentInstance;

    expect(component.ownFieldText(field('name', 'name'))).toBe('Ada');
    expect(component.ownFieldText(field('place', 'location'))).toBe('Berlin');
    expect(component.ownFieldText(field('day', 'date'))).toBe(component.todayLabel);
    expect(component.ownFieldText(field('ok', 'checkbox'))).toBeNull();
    expect(component.ownFieldImage(field('sig', 'signature'))).toBe('data:a');
    expect(component.ownFieldImage(field('ini', 'initials'))).toBeNull();
    expect(component.isMissing(field('ini', 'initials'))).toBe(true);
    expect(component.ownFieldAriaLabel(field('sig', 'signature'))).toContain('filled');
  });

  it('shows who fills the fields of others', () => {
    const component = create().componentInstance;

    expect(component.otherFieldText(field('a', 'text', false))).toBe('Acme');
    expect(component.otherFieldText(field('a', 'text', false, 'done'))).toBe('done');
    expect(component.otherFieldText(field('a', 'checkbox', false))).toBe('');
    expect(component.otherFieldLabel(field('a', 'location', false))).toBe('Place of Acme');
  });
});
