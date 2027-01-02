import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import type { CreateAdminCustomerProfileDto } from '../../types/profile-requests.types';

import { CustomerCreateDialogComponent } from './customer-create-dialog.component';

@Component({ template: '' })
class EmptyComponent {}

describe('CustomerCreateDialogComponent', () => {
  let fixture: ComponentFixture<CustomerCreateDialogComponent>;
  let created: CreateAdminCustomerProfileDto[];

  beforeEach(() => {
    created = [];
    TestBed.overrideComponent(CustomerCreateDialogComponent, { set: { imports: [EmptyComponent], template: '' } });
    fixture = TestBed.createComponent(CustomerCreateDialogComponent);
    fixture.componentInstance.created.subscribe((dto) => created.push(dto));
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('needs an account and a valid address for e-invoices', () => {
    const dialog = fixture.componentInstance;

    dialog.submit();
    Object.assign(dialog.form(), { userId: 'u-1', einvoiceEndpoint: '4012345000009' });
    dialog.submit();
    expect(created).toEqual([]);

    dialog.form().einvoiceEndpoint = '0088:4012345000009';
    dialog.submit();
    expect(created).toEqual([
      expect.objectContaining({ userId: 'u-1', einvoiceEndpoint: '0088:4012345000009', einvoiceFormat: null }),
    ]);
  });

  it('keeps what was typed after an error, and starts empty the next time', () => {
    const dialog = fixture.componentInstance;

    dialog.form().city = 'Bonn';
    fixture.componentRef.setInput('error', 'Profile exists');
    fixture.detectChanges();
    expect(dialog.form().city).toBe('Bonn');

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(dialog.form().city).toBeFalsy();
  });
});
