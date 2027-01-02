import { TestBed } from '@angular/core/testing';
import type { PdfFieldDefinition } from '@decabill/documents-api';

import { PDF_FIELD_DEFAULT_SIZE } from '../../constants/document-editor.constants';
import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { PdfFieldsEditorComponent } from './pdf-fields-editor.component';

describe('PdfFieldsEditorComponent', () => {
  const field: PdfFieldDefinition = {
    id: 'f1',
    type: 'signature',
    role: 'client',
    required: true,
    page: 1,
    x: 0.1,
    y: 0.1,
    w: 0.3,
    h: 0.06,
  };

  beforeAll(() => {
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  function create(fields: PdfFieldDefinition[] = [field]) {
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
      render: () => ({ promise: Promise.resolve() }),
    };
    const loader = {
      open: jest
        .fn()
        .mockResolvedValue({ numPages: 2, getPage: jest.fn().mockResolvedValue(page), destroy: jest.fn() }),
    };

    TestBed.configureTestingModule({ providers: [{ provide: PdfPagesFacade, useValue: loader }] });

    const fixture = TestBed.createComponent(PdfFieldsEditorComponent);
    const emitted: PdfFieldDefinition[][] = [];

    fixture.componentRef.setInput('fields', fields);
    fixture.componentRef.setInput('roles', [
      { key: 'client', label: 'Client' },
      { key: 'provider', label: 'Provider' },
    ]);
    fixture.componentRef.setInput('pageWidth', 600);
    fixture.componentInstance.fieldsChange.subscribe((value) => emitted.push(value));
    fixture.detectChanges();

    return { fixture, emitted, component: fixture.componentInstance };
  }

  function pointer(type: string, init: { clientX: number; clientY: number; target?: HTMLElement }): PointerEvent {
    const event = new MouseEvent(type, { clientX: init.clientX, clientY: init.clientY, button: 0 }) as PointerEvent;

    if (init.target) Object.defineProperty(event, 'currentTarget', { value: init.target });

    return event;
  }

  function layer(): HTMLElement {
    const element = document.createElement('div');

    element.className = 'pdf-fields-layer';
    element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 800 }) as DOMRect;

    return element;
  }

  it('renders the PDF pages with their fields', async () => {
    const { fixture } = create();

    fixture.componentRef.setInput('data', new ArrayBuffer(4));
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('[data-testid="doc-pdf-layer"]')).toHaveLength(2);
    expect(element.querySelectorAll('[data-testid="doc-pdf-field"]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="doc-pdf-field"]')?.getAttribute('aria-label')).toBe(
      'Signature (Client)',
    );
  });

  it('draws a field with the palette type, role and required flag', () => {
    const { component, emitted } = create([]);

    component.type.set('text');
    component.role.set('provider');
    component.required.set(false);
    component.startDraw(pointer('pointerdown', { clientX: 60, clientY: 80, target: layer() }), {
      page: 2,
      width: 600,
      height: 800,
    });
    component.onPointerMove(pointer('pointermove', { clientX: 240, clientY: 120 }));
    component.onPointerUp();

    expect(emitted[0]).toEqual([
      expect.objectContaining({
        type: 'text',
        role: 'provider',
        required: false,
        page: 2,
        x: 0.1,
        y: 0.1,
        w: 0.3,
        h: 0.05,
      }),
    ]);
  });

  it('places the default size on a click', () => {
    const { component, emitted } = create([]);

    component.startDraw(pointer('pointerdown', { clientX: 300, clientY: 400, target: layer() }), {
      page: 1,
      width: 600,
      height: 800,
    });
    component.onPointerUp();

    expect(emitted[0][0]).toEqual(
      expect.objectContaining({
        type: 'signature',
        role: 'client',
        ...PDF_FIELD_DEFAULT_SIZE.signature,
        x: 0.5,
        y: 0.5,
      }),
    );
  });

  it('moves and resizes a field within the page', () => {
    const { component, emitted } = create();
    const target = document.createElement('span');
    const pageLayer = layer();

    pageLayer.appendChild(target);
    component.startMove(pointer('pointerdown', { clientX: 100, clientY: 100, target }), field, 'move');
    component.onPointerMove(pointer('pointermove', { clientX: 160, clientY: 180 }));
    component.onPointerUp();

    expect(emitted[0][0]).toEqual(expect.objectContaining({ x: 0.2, y: 0.2, w: 0.3 }));

    component.startMove(pointer('pointerdown', { clientX: 100, clientY: 100, target }), field, 'resize');
    component.onPointerMove(pointer('pointermove', { clientX: 5000, clientY: 100 }));
    component.onPointerUp();

    expect(emitted[1][0]).toEqual(expect.objectContaining({ x: 0.1, w: 0.9 }));
  });

  it('removes a field with Delete', () => {
    const { component, emitted } = create();

    component.onFieldKeydown(new KeyboardEvent('keydown', { key: 'Delete' }), field);

    expect(emitted[0]).toEqual([]);
  });

  it('does not draw without roles or when disabled', () => {
    const { fixture, component, emitted } = create([]);

    fixture.componentRef.setInput('disabled', true);
    component.startDraw(pointer('pointerdown', { clientX: 1, clientY: 1, target: layer() }), {
      page: 1,
      width: 600,
      height: 800,
    });
    component.onPointerUp();

    expect(emitted).toEqual([]);
  });
});
