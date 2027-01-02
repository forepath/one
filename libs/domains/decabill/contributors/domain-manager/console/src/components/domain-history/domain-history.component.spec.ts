import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { findByTestId } from '../../testing/domain-manager.testing';

import { DomainHistoryComponent } from './domain-history.component';

describe('DomainHistoryComponent', () => {
  it('shows the orders with their result, or that there are none', () => {
    TestBed.configureTestingModule({ imports: [DomainHistoryComponent], providers: [provideRouter([])] });

    const fixture = TestBed.createComponent(DomainHistoryComponent);
    const text = (): string => findByTestId(fixture, 'domain-operations')?.textContent ?? '';

    fixture.componentRef.setInput('operations', []);
    fixture.detectChanges();
    expect(text()).toContain('Nothing was ordered at the registrar yet.');

    fixture.componentRef.setInput('operations', [
      { id: 'o1', kind: 'register', status: 'succeeded', errorCode: null, updatedAt: '2026-12-30T12:00:00.000Z' },
    ]);
    fixture.detectChanges();
    expect(text()).toContain('Dec 30, 2026');
    expect(text()).toContain(fixture.componentInstance.statusLabel('succeeded'));
  });
});
