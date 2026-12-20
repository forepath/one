import { TestBed } from '@angular/core/testing';

import { DocumentMarkdownEditorComponent } from '../markdown-token-editor/markdown-token-editor.component';

import { DocumentTextEditorComponent } from './document-text-editor.component';

jest.mock('../markdown-token-editor/markdown-token-editor.component', () => {
  const { Component, EventEmitter, Input, Output } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-document-markdown-editor', standalone: true, template: '' })
  class DocumentMarkdownEditorComponent {
    @Input() markdown = '';
    @Input() disabled = false;
    @Input() roles: unknown[] = [];
    @Input() ariaLabel: string | null = null;
    @Output() markdownChange = new EventEmitter<string>();
    readonly insert = jest.fn();
  }

  return { DocumentMarkdownEditorComponent };
});

describe('DocumentTextEditorComponent', () => {
  function create(roles = [{ key: 'client', label: 'Client' }]) {
    TestBed.configureTestingModule({});

    const fixture = TestBed.createComponent(DocumentTextEditorComponent);

    fixture.componentRef.setInput('roles', roles);
    fixture.componentRef.setInput('markdown', 'Hello');
    fixture.detectChanges();

    const editor = fixture.debugElement.query(
      (node) => node.componentInstance instanceof DocumentMarkdownEditorComponent,
    ).componentInstance as { insert: jest.Mock; markdownChange: { emit(value: string): void } };

    return { fixture, editor, element: fixture.nativeElement as HTMLElement };
  }

  function click(element: HTMLElement, testId: string): void {
    const host = element.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

    (host?.querySelector<HTMLElement>('button') ?? host)?.click();
  }

  it('inserts a field token for the chosen type, role and required flag', () => {
    const { fixture, editor, element } = create();

    expect(element.querySelector('[data-testid="doc-text-field-panel"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="doc-text-variable-panel"]')).not.toBeNull();

    fixture.componentInstance.fieldType.set('date');
    fixture.componentInstance.fieldRequired.set(false);
    fixture.componentInstance.insertField();

    expect(editor.insert).toHaveBeenCalledWith(expect.stringMatching(/^\[\[date:client:f_[A-Za-z0-9]+\?\]\]$/));
  });

  it('inserts a variable token', () => {
    const { fixture, editor, element } = create();

    fixture.componentInstance.variable.set('customer.company');
    click(element, 'doc-text-insert-variable');

    expect(editor.insert).toHaveBeenCalledWith('{{customer.company}}');
  });

  it('asks for a role before fields can be placed', () => {
    const { fixture, editor, element } = create([]);

    expect(element.querySelector('[data-testid="doc-text-no-roles"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="doc-text-field-panel"]')).toBeNull();
    fixture.componentInstance.insertField();
    expect(editor.insert).not.toHaveBeenCalled();
  });

  it('passes the markdown changes on and hides the toolbar when disabled', () => {
    const { fixture, editor, element } = create();
    const changes: string[] = [];

    fixture.componentInstance.markdownChange.subscribe((value) => changes.push(value));
    editor.markdownChange.emit('Changed');
    expect(changes).toEqual(['Changed']);

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(element.querySelector('[role="toolbar"]')).toBeNull();
    expect(element.querySelector('[data-testid="doc-text-editor"]')).not.toBeNull();
  });
});
