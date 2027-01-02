import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcEditableTextComponent } from './editable-text.component';

describe('FpcEditableTextComponent', () => {
  let fixture: ComponentFixture<FpcEditableTextComponent>;
  const saved: string[] = [];
  const host = (): HTMLElement => fixture.nativeElement;
  const field = (): HTMLInputElement | null => host().querySelector('input');
  const set = async (inputs: Record<string, unknown>): Promise<void> => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    await fixture.whenStable();
  };
  const open = async (): Promise<void> => {
    (host().querySelector('[role="button"]') as HTMLElement).click();
    await fixture.whenStable();
  };
  const leave = (text: string): void => {
    const element = field() as HTMLInputElement;

    element.value = text;
    element.dispatchEvent(new Event('input'));
    element.dispatchEvent(new Event('focusout', { bubbles: true }));
  };

  beforeEach(() => {
    saved.length = 0;
    fixture = TestBed.createComponent(FpcEditableTextComponent);
    document.body.append(host());
    fixture.componentInstance.save.subscribe((text) => saved.push(text));

    for (const [name, value] of Object.entries({ value: 'Old', recordId: '1', ariaLabel: 'Title' }))
      fixture.componentRef.setInput(name, value);

    fixture.autoDetectChanges();
  });

  afterEach(() => host().remove());

  it('opens the field with the text and the focus', async () => {
    await open();

    expect(field()?.value).toBe('Old');
    expect(document.activeElement).toBe(field());
  });

  it('stays open until the new text has arrived', async () => {
    await open();
    fixture.componentInstance.save.subscribe(() => fixture.componentRef.setInput('saving', true));
    leave(' New ');
    await fixture.whenStable();

    expect(saved).toEqual(['New']);
    expect(field()?.disabled).toBe(true);

    await set({ value: 'New', saving: false });
    expect(field()).toBeNull();
    expect(host().textContent).toContain('New');
  });

  it('keeps the typed text if saving has failed, and can save again', async () => {
    await open();
    fixture.componentInstance.save.subscribe(() => fixture.componentRef.setInput('saving', true));
    leave('New');
    await fixture.whenStable();
    await set({ saving: false });

    expect(field()?.value).toBe('New');

    leave('New');
    expect(saved).toEqual(['New', 'New']);
  });

  it.each(['', '  ', 'Old', ' Old '])('closes without saving for "%s"', async (text) => {
    await open();
    leave(text);
    await fixture.whenStable();

    expect(saved).toEqual([]);
    expect(field()).toBeNull();
    expect(host().textContent).toContain('Old');
  });

  it('closes for another record', async () => {
    await open();
    await set({ recordId: '2', value: 'Other' });

    expect(field()).toBeNull();
    expect(host().textContent).toContain('Other');
  });

  it('cannot be opened without the right', async () => {
    await set({ editable: false });

    expect(host().querySelector('[role="button"]')).toBeNull();
    expect(host().textContent).toContain('Old');
  });
});
