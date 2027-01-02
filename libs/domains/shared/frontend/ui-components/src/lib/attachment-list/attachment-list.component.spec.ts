import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { type FpcAttachment, FpcAttachmentListComponent } from './attachment-list.component';

describe('FpcAttachmentListComponent', () => {
  const offer = { id: '1', fileName: 'offer.pdf', byteSize: 1536 };
  const plan = { id: '2', fileName: 'plan.png', byteSize: 10 };
  let fixture: ComponentFixture<FpcAttachmentListComponent>;
  const added: File[][] = [];
  const removed: FpcAttachment[] = [];
  const downloaded: FpcAttachment[] = [];
  const host = (): HTMLElement => fixture.nativeElement;
  const drop = (): void => {
    const files = [new File(['x'], 'x.txt'), new File(['y'], 'y.txt')];

    host()
      .querySelector('fpc-file-drop')
      ?.dispatchEvent(Object.assign(new Event('drop', { cancelable: true }), { dataTransfer: { files } }));
  };

  beforeEach(() => {
    for (const list of [added, removed, downloaded]) list.length = 0;

    fixture = TestBed.createComponent(FpcAttachmentListComponent);
    fixture.componentInstance.add.subscribe((files) => added.push(files));
    fixture.componentInstance.remove.subscribe((item) => removed.push(item));
    fixture.componentInstance.download.subscribe((item) => downloaded.push(item));

    const inputs = {
      items: [offer, plan],
      label: 'Attachments',
      addLabel: 'Add attachment',
      downloadLabel: 'Download attachment',
      emptyText: 'No attachments yet.',
    };

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
  });

  it('shows name and readable size, and offers the download', () => {
    expect(host().textContent).toContain('offer.pdf');
    expect(host().textContent).toContain('1.5 KB');

    const buttons = host().querySelectorAll<HTMLElement>('[aria-label="Download attachment"]');

    buttons[1].click();
    expect(downloaded).toEqual([plan]);
  });

  it('opens the file dialog, and takes dropped files', () => {
    const click = jest.spyOn(host().querySelector('input') as HTMLInputElement, 'click').mockImplementation();

    host().querySelector<HTMLElement>('[aria-label="Add attachment"]')?.click();
    expect(click).toHaveBeenCalled();

    drop();
    expect(added[0]).toHaveLength(2);
  });

  it('removes one file', () => {
    Array.from(host().querySelectorAll<HTMLElement>('button'))
      .find((button) => button.querySelector('.bi-trash'))
      ?.click();
    fixture.detectChanges();

    expect(removed).toEqual([offer]);
  });

  it('only offers the download without the right to change', () => {
    fixture.componentRef.setInput('editable', false);
    fixture.detectChanges();
    drop();

    expect(added).toEqual([]);
    expect(host().querySelector('.bi-trash')).toBeNull();
    expect(host().querySelectorAll('[aria-label="Download attachment"]')).toHaveLength(2);
  });
});
