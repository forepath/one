import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminSupplierInvoicesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { of, throwError } from 'rxjs';

import { SupplierSupportingDocumentsComponent } from './supplier-supporting-documents.component';

jest.mock('@forepath/shared/frontend/util-download', () => ({ saveFile: jest.fn() }));

describe('SupplierSupportingDocumentsComponent', () => {
  const note = { id: 'd1', fileName: 'note.pdf', byteSize: 2048, deletable: true } as never;
  const service = {
    listSupportingDocuments: jest.fn(),
    uploadSupportingDocument: jest.fn(),
    downloadSupportingDocument: jest.fn(),
    deleteSupportingDocument: jest.fn(),
  };
  let fixture: ComponentFixture<SupplierSupportingDocumentsComponent>;
  let component: SupplierSupportingDocumentsComponent;

  beforeEach(() => {
    jest.clearAllMocks();
    service.listSupportingDocuments.mockReturnValue(of([note]));
    TestBed.configureTestingModule({
      imports: [SupplierSupportingDocumentsComponent],
      providers: [{ provide: AdminSupplierInvoicesService, useValue: service }],
    });
    fixture = TestBed.createComponent(SupplierSupportingDocumentsComponent);
    fixture.componentRef.setInput('invoiceId', 'i1');
    fixture.detectChanges();
    component = fixture.componentInstance;
  });

  it('lists the documents of the invoice, also of the next one', () => {
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('note.pdf');

    fixture.componentRef.setInput('invoiceId', 'i2');
    fixture.detectChanges();
    expect(service.listSupportingDocuments.mock.calls).toEqual([['i1'], ['i2']]);
  });

  it('uploads, downloads and deletes', () => {
    const file = new File(['x'], 'po.pdf');
    const blob = new Blob(['x']);

    service.uploadSupportingDocument.mockReturnValue(of(note));
    service.downloadSupportingDocument.mockReturnValue(of(blob));
    service.deleteSupportingDocument.mockReturnValue(of(undefined));

    component.upload();
    expect(service.uploadSupportingDocument).not.toHaveBeenCalled();

    component.file.set(file);
    component.upload();
    expect(service.uploadSupportingDocument).toHaveBeenCalledWith('i1', file);
    expect(component.file()).toBeNull();

    component.download(note);
    expect(saveFile).toHaveBeenCalledWith(blob, 'note.pdf');

    component.remove(note);
    expect(service.deleteSupportingDocument).toHaveBeenCalledWith('i1', 'd1');
    expect(service.listSupportingDocuments).toHaveBeenCalledTimes(3);
  });

  it('shows why something failed', () => {
    service.deleteSupportingDocument.mockReturnValue(throwError(() => ({ error: { message: 'In use' } })));
    component.remove(note);

    expect(component.busy()).toBe(false);
    expect(component.error()).toBeTruthy();
  });
});
