import { TestBed } from '@angular/core/testing';

import { PortalComparisonMatrixComponent } from './comparison-matrix.component';

describe('PortalComparisonMatrixComponent', () => {
  it('explains every rating in a tooltip that also opens on focus', () => {
    const fixture = TestBed.configureTestingModule({ imports: [PortalComparisonMatrixComponent] }).createComponent(
      PortalComparisonMatrixComponent,
    );

    fixture.componentRef.setInput('slug', 'whmcs');
    fixture.componentRef.setInput('competitorColumnLabel', 'Other');
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const rows = fixture.componentInstance.rows;
    const anchors = host.querySelectorAll('.fpc-tooltip__anchor');

    expect(anchors).toHaveLength(rows.length * 2);

    anchors[1].dispatchEvent(new Event('focusin'));
    fixture.detectChanges();

    expect(document.querySelector('.fpc-tooltip__bubble')?.textContent?.trim()).toBe(rows[0].competitorTooltip);
  });
});
