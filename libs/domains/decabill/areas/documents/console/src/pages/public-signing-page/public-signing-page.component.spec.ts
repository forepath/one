import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

import { DocumentSigningComponent } from '../../components/document-signing/document-signing.component';
import { EmployeeSigningPageComponent } from '../employee-signing-page/employee-signing-page.component';

import { PublicSigningPageComponent } from './public-signing-page.component';

@Component({ selector: 'framework-document-signing', template: '' })
class SigningStubComponent {
  readonly target = input<unknown>(null);
  readonly embedded = input<unknown>(false);
}

function route(params: Record<string, string>) {
  const map = convertToParamMap(params);

  return { provide: ActivatedRoute, useValue: { paramMap: of(map), snapshot: { paramMap: map } } };
}

describe('signing pages', () => {
  beforeEach(() => {
    TestBed.overrideComponent(PublicSigningPageComponent, {
      remove: { imports: [DocumentSigningComponent] },
      add: { imports: [SigningStubComponent] },
    });
    TestBed.overrideComponent(EmployeeSigningPageComponent, {
      remove: { imports: [DocumentSigningComponent] },
      add: { imports: [SigningStubComponent] },
    });
  });

  it('public page signs with the link token', () => {
    TestBed.configureTestingModule({ imports: [PublicSigningPageComponent], providers: [route({ token: 'tok' })] });

    const fixture = TestBed.createComponent(PublicSigningPageComponent);

    fixture.detectChanges();
    expect(fixture.componentInstance.target()).toEqual({ kind: 'public', token: 'tok' });
    expect(document.head.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer');
    fixture.destroy();
    expect(document.head.querySelector('meta[name="referrer"]')).toBeNull();
  });

  it('employee page signs the document of the route', () => {
    TestBed.configureTestingModule({ imports: [EmployeeSigningPageComponent], providers: [route({ id: 'd1' })] });

    const fixture = TestBed.createComponent(EmployeeSigningPageComponent);

    fixture.detectChanges();
    expect(fixture.componentInstance.target()).toEqual({ kind: 'employee', documentId: 'd1' });
  });
});
