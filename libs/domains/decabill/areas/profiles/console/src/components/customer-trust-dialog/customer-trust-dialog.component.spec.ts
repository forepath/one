import { TestBed } from '@angular/core/testing';

import { CustomerTrustDialogComponent } from './customer-trust-dialog.component';

describe('CustomerTrustDialogComponent', () => {
  it('explains the score and computes it again on demand', () => {
    const fixture = TestBed.createComponent(CustomerTrustDialogComponent);
    const recompute = jest.fn();

    fixture.componentInstance.recompute.subscribe(recompute);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('name', 'ACME');
    fixture.componentRef.setInput('detail', {
      profileId: 'p1',
      score: 85,
      level: 'yellow',
      baseScore: 100,
      computedAt: '2026-12-01T00:00:00Z',
      factors: [{ id: 'late', label: 'Paid late', description: '', points: -15 }],
    });
    fixture.detectChanges();

    const text = document.body.textContent ?? '';

    for (const part of ['ACME', '85', 'Needs attention', 'Paid late', '-15']) expect(text).toContain(part);

    [...document.querySelectorAll('button')].find(({ textContent }) => textContent?.includes('Recompute'))?.click();
    expect(recompute).toHaveBeenCalledTimes(1);
    fixture.destroy();
  });
});
