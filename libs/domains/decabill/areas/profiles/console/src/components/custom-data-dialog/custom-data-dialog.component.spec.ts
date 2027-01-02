import { type ComponentFixture, TestBed } from '@angular/core/testing';

import type { CustomDataChange } from '../../types/custom-data.types';

import { CustomDataDialogComponent } from './custom-data-dialog.component';

describe('CustomDataDialogComponent', () => {
  let fixture: ComponentFixture<CustomDataDialogComponent>;
  let saved: CustomDataChange[];

  beforeEach(() => {
    fixture = TestBed.createComponent(CustomDataDialogComponent);
    saved = [];
    fixture.componentInstance.saved.subscribe((change) => saved.push(change));
    fixture.componentRef.setInput('kind', 'customer');
    fixture.componentRef.setInput('name', 'ACME');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('cannot save before the stored data is there', () => {
    fixture.componentInstance.save();
    expect(saved).toEqual([]);
  });

  it('adds and removes entries', () => {
    const dialog = fixture.componentInstance;

    fixture.componentRef.setInput('stored', { customData: { crm: '1', erp: '2' }, customDataVersion: 'v1' });
    fixture.detectChanges();
    dialog.removeRow(0);
    dialog.addRow();
    Object.assign(dialog.rows()[1], { key: 'hr', value: '3' });
    dialog.save();

    expect(saved).toEqual([
      { stored: { customData: { crm: '1', erp: '2' }, customDataVersion: 'v1' }, next: { erp: '2', hr: '3' } },
    ]);
    expect(dialog.itemLabel({ key: '', value: '', existingKey: false }, 1)).toBe('Entry 2');
  });

  it('does not save a key twice or while it is saving', () => {
    const dialog = fixture.componentInstance;

    fixture.componentRef.setInput('stored', { customData: { crm: '1' }, customDataVersion: 'v1' });
    fixture.detectChanges();
    dialog.addRow();
    dialog.rows()[1].key = 'crm';
    dialog.save();

    dialog.removeRow(1);
    fixture.componentRef.setInput('saving', true);
    dialog.save();
    expect(saved).toEqual([]);
  });

  describe('when somebody else was faster', () => {
    const conflict = { customData: { crm: '1', erp: '20', hr: '5' }, customDataVersion: 'v2' };
    const closed = jest.fn();

    beforeEach(() => {
      const dialog = fixture.componentInstance;

      closed.mockClear();
      dialog.conflictClosed.subscribe(closed);
      fixture.componentRef.setInput('stored', { customData: { crm: '1', erp: '2' }, customDataVersion: 'v1' });
      fixture.detectChanges();
      // I have removed one entry and added another one
      dialog.removeRow(0);
      dialog.addRow();
      Object.assign(dialog.rows()[1], { key: 'tax', value: '9' });
      fixture.componentRef.setInput('conflict', conflict);
      fixture.detectChanges();
    });

    it('keeps my changes and those of the other person', () => {
      const dialog = fixture.componentInstance;

      dialog.applyMine();
      dialog.save();

      expect(closed).toHaveBeenCalledTimes(1);
      expect(saved).toEqual([{ stored: conflict, next: { erp: '20', hr: '5', tax: '9' } }]);
      expect(dialog.rows().find(({ key }) => key === 'tax')?.existingKey).toBe(false);
    });

    it('can take what is saved instead', () => {
      fixture.componentInstance.discardMine();
      fixture.componentInstance.save();

      expect(saved).toEqual([{ stored: conflict, next: conflict.customData }]);
    });
  });
});
