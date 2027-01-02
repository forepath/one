import { type ComponentFixture, TestBed } from '@angular/core/testing';

import type { FpcFileRejection } from './file-check.utils';
import { FpcFileDropComponent } from './file-drop.component';

describe('FpcFileDropComponent', () => {
  let fixture: ComponentFixture<FpcFileDropComponent>;
  const picked: File[][] = [];
  const rejected: FpcFileRejection[][] = [];
  const pdf = new File(['pdf'], 'a.pdf', { type: 'application/pdf' });
  const text = new File(['text'], 'a.txt', { type: 'text/plain' });
  const host = (): HTMLElement => fixture.nativeElement;
  const field = (): HTMLInputElement => host().querySelector('input') as HTMLInputElement;
  const fire = (type: string, files: File[] = [], key = 'dataTransfer'): Event => {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
      [key]: { files, types: files.length > 0 ? ['Files'] : ['text/plain'] },
    });

    host().dispatchEvent(event);
    fixture.detectChanges();

    return event;
  };

  beforeEach(() => {
    picked.length = 0;
    rejected.length = 0;
    fixture = TestBed.createComponent(FpcFileDropComponent);
    fixture.componentInstance.picked.subscribe((files) => picked.push(files));
    fixture.componentInstance.rejected.subscribe((files) => rejected.push(files));
    fixture.componentRef.setInput('accept', '.pdf');
    fixture.detectChanges();
  });

  it('takes chosen files and allows the same one again', () => {
    const click = jest.spyOn(field(), 'click').mockImplementation();

    fixture.componentInstance.browse();
    expect(click).toHaveBeenCalled();

    Object.defineProperty(field(), 'files', { value: [pdf] });
    const clear = jest.spyOn(field(), 'value', 'set');

    field().dispatchEvent(new Event('change'));
    expect(picked).toEqual([[pdf]]);
    expect(clear).toHaveBeenCalledWith('');
  });

  it('takes dropped and pasted files', () => {
    expect(fire('drop', [pdf]).defaultPrevented).toBe(true);
    expect(fire('paste', [pdf], 'clipboardData').defaultPrevented).toBe(true);
    expect(picked).toEqual([[pdf], [pdf]]);
  });

  it('leaves text to the fields inside', () => {
    expect(fire('paste', [], 'clipboardData').defaultPrevented).toBe(false);
    expect(fire('dragover').defaultPrevented).toBe(false);
    expect(picked).toEqual([]);
  });

  it('reports files that cannot be used, and takes only one without `multiple`', () => {
    fire('drop', [text, pdf, pdf]);

    expect(picked).toEqual([[pdf]]);
    expect(rejected[0].map(({ reason }) => reason)).toEqual(['type', 'count']);

    fixture.componentRef.setInput('multiple', true);
    fixture.detectChanges();
    fire('drop', [pdf, pdf]);
    expect(picked[1]).toHaveLength(2);
  });

  it('shows where a file can be dropped', () => {
    fire('dragover', [pdf]);
    expect(host().classList).toContain('fpc-file-drop--over');

    fire('dragleave');
    expect(host().classList).not.toContain('fpc-file-drop--over');
  });

  it('takes nothing while it is disabled', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    const click = jest.spyOn(field(), 'click').mockImplementation();

    fixture.componentInstance.browse();
    fire('drop', [pdf]);
    fire('dragover', [pdf]);

    expect(click).not.toHaveBeenCalled();
    expect(picked).toEqual([]);
    expect(host().classList).not.toContain('fpc-file-drop--over');
  });

  it('shows progress and error', () => {
    fixture.componentRef.setInput('progress', 0);
    fixture.componentRef.setInput('error', 'Too large');
    fixture.detectChanges();

    expect(host().querySelector('fpc-progress')).not.toBeNull();
    expect(host().querySelector('fpc-alert')?.textContent).toContain('Too large');
  });
});
