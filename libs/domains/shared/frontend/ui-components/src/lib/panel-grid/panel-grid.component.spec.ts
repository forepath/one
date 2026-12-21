import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcPanelGridComponent } from './panel-grid.component';

describe('FpcPanelGridComponent', () => {
  let fixture: ComponentFixture<FpcPanelGridComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(FpcPanelGridComponent);
    host = fixture.nativeElement as HTMLElement;
  });

  it('is bordered and content-sized by default', () => {
    fixture.detectChanges();

    expect(host.classList).toContain('fpc-panel-grid--bordered');
    expect(host.classList).not.toContain('fpc-panel-grid--fill');
    expect(host.style.getPropertyValue('--fpc-panel-grid-columns')).toBe('2');
  });

  it('fills the remaining height when asked to', () => {
    fixture.componentRef.setInput('fill', true);
    fixture.componentRef.setInput('columns', 3);
    fixture.detectChanges();

    expect(host.classList).toContain('fpc-panel-grid--fill');
    expect(host.style.getPropertyValue('--fpc-panel-grid-columns')).toBe('3');
  });

  it('fixes the row height for dashboard layouts', () => {
    fixture.detectChanges();
    expect(host.style.getPropertyValue('--fpc-panel-grid-row-height')).toBe('');

    fixture.componentRef.setInput('rowHeight', '96px');
    fixture.detectChanges();
    expect(host.style.getPropertyValue('--fpc-panel-grid-row-height')).toBe('96px');
  });

  it('stretches only the last panel to the free height (stretchLast)', () => {
    fixture.componentRef.setInput('stretchLast', true);
    fixture.detectChanges();

    const grid = host.querySelector('.fpc-panel-grid__grid') as HTMLElement;
    const first = document.createElement('fpc-panel');
    const last = document.createElement('fpc-panel');

    grid.append(first, last);
    first.style.minHeight = '99px';
    const parent = document.createElement('div');

    parent.append(host);
    parent.getBoundingClientRect = () => ({ bottom: 900 }) as DOMRect;
    last.getBoundingClientRect = () => ({ top: 400 }) as DOMRect;
    (fixture.componentInstance as unknown as { stretchLastPanel(): void }).stretchLastPanel();

    expect(host.classList).toContain('fpc-panel-grid--stretch-last');
    expect(last.style.minHeight).toBe('500px');
    expect(first.style.minHeight).toBe('');

    // Content taller than the area: no minimum.
    last.getBoundingClientRect = () => ({ top: 1000 }) as DOMRect;
    (fixture.componentInstance as unknown as { stretchLastPanel(): void }).stretchLastPanel();
    expect(last.style.minHeight).toBe('');
  });
});
