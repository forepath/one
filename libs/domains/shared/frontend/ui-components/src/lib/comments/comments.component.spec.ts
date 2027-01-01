import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcCommentsComponent } from './comments.component';

describe('FpcCommentsComponent', () => {
  let fixture: ComponentFixture<FpcCommentsComponent>;
  const added: string[] = [];
  const host = (): HTMLElement => fixture.nativeElement;
  const field = (): HTMLTextAreaElement => host().querySelector('textarea') as HTMLTextAreaElement;
  const button = (): HTMLButtonElement => host().querySelector('button') as HTMLButtonElement;
  const set = (inputs: Record<string, unknown>): void => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  };
  const type = (text: string): void => {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    added.length = 0;
    fixture = TestBed.createComponent(FpcCommentsComponent);
    fixture.componentInstance.add.subscribe((body) => added.push(body));
    set({
      comments: [],
      recordId: '1',
      title: 'Comments',
      placeholder: 'Add a comment...',
      addLabel: 'Add',
      emptyText: 'No comments yet.',
      unknownAuthorTitle: 'Not known',
    });
  });

  it('shows the comments with author and time', () => {
    expect(host().textContent).toContain('No comments yet.');

    set({
      comments: [
        { id: 'a', createdAt: '2026-10-29T10:05:00Z', author: 'anna@example.com', body: 'First' },
        { id: 'b', createdAt: '2026-10-30T10:05:00Z', author: null, body: 'Second' },
      ],
    });

    const [first, second] = Array.from(host().querySelectorAll('li'));

    expect(first.textContent).toContain('2026');
    expect(first.textContent).toContain('anna@example.com');
    expect(first.textContent).toContain('First');
    expect(second.querySelector('[title="Not known"]')?.textContent).toBe('-');
    expect(host().textContent).not.toContain('No comments yet.');
  });

  it('sends the text once, without blanks around it', () => {
    expect(button().disabled).toBe(true);

    type('  Hello ');
    button().click();
    fixture.detectChanges();
    button().click();

    expect(added).toEqual(['Hello']);
    expect(field().value).toBe('');
  });

  it('waits while a comment is saved', () => {
    type('Hello');
    set({ saving: true });
    button().click();

    expect(added).toEqual([]);
  });

  it('keeps the draft for the same record only', () => {
    type('Hello');
    set({ comments: [], recordId: '1' });
    expect(field().value).toBe('Hello');

    set({ recordId: '2' });
    expect(field().value).toBe('');
  });

  it('has no field if nothing may be added', () => {
    set({ canAdd: false });
    expect(host().querySelector('textarea')).toBeNull();
  });
});
