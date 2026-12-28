import { TestBed } from '@angular/core/testing';

import { FpcMadeInBadgeComponent } from './made-in-badge.component';

describe('FpcMadeInBadgeComponent', () => {
  it('shows the label, with the flag as decoration only', () => {
    const fixture = TestBed.createComponent(FpcMadeInBadgeComponent);

    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;

    expect(host.textContent?.trim()).toBe('Made in Germany');
    expect(host.querySelector('.made-in__flag')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelectorAll('.made-in__square')).toHaveLength(3);
  });
});
