import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { DocumentSigningComponent } from '../../components/document-signing/document-signing.component';

import { EmployeeSigningPageComponent } from './employee-signing-page.component';

@Component({ selector: 'framework-document-signing', template: '' })
class SigningStubComponent {
  readonly target = input<unknown>();
  readonly embedded = input<unknown>();
  readonly titleChange = output<string>();
}

describe('EmployeeSigningPageComponent', () => {
  function create(id: string | null): EmployeeSigningPageComponent {
    const params = convertToParamMap(id ? { id } : {});

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(params), snapshot: { paramMap: params } } },
      ],
    });
    TestBed.overrideComponent(EmployeeSigningPageComponent, {
      remove: { imports: [DocumentSigningComponent] },
      add: { imports: [SigningStubComponent] },
    });

    const fixture = TestBed.createComponent(EmployeeSigningPageComponent);

    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('signs as the employee and leads back to the document', () => {
    const page = create('d1');

    expect(page.target()).toEqual({ kind: 'employee', documentId: 'd1' });
    expect(page.backLink()).toEqual(['/administration/documents', 'd1']);
  });

  it('leads back to the list without an id', () => {
    const page = create(null);

    expect(page.target()).toBeNull();
    expect(page.backLink()).toEqual(['/administration/documents']);
  });
});
