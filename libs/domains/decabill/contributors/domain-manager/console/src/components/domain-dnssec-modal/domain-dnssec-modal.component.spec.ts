import { TestBed } from '@angular/core/testing';

import { DomainDnssecModalComponent } from './domain-dnssec-modal.component';

describe('DomainDnssecModalComponent', () => {
  it('needs a complete key and starts empty each time', () => {
    const fixture = TestBed.createComponent(DomainDnssecModalComponent);
    const modal = fixture.componentInstance;
    const submitted = jest.fn();
    const setOpen = (isOpen: boolean): void => {
      fixture.componentRef.setInput('open', isOpen);
      fixture.detectChanges();
    };

    modal.submitted.subscribe(submitted);
    setOpen(true);
    modal.set({ keyTag: '1' });
    modal.submit();
    expect(submitted).not.toHaveBeenCalled();
    modal.set({ digest: 'ab'.repeat(32) });
    modal.submit();
    expect(submitted).toHaveBeenCalledWith(expect.objectContaining({ keyTag: 1, algorithm: 13, digestType: 2 }));

    setOpen(false);
    setOpen(true);
    expect(modal.form().digest).toBe('');
  });
});
