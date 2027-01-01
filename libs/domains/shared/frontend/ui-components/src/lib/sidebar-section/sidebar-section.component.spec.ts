import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcSidebarSectionComponent } from './sidebar-section.component';

describe('FpcSidebarSectionComponent', () => {
  let fixture: ComponentFixture<FpcSidebarSectionComponent>;
  const root = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    root().querySelector<HTMLButtonElement>(`[data-testid="sidebar-section-${name}"]`) as HTMLButtonElement;
  const render = (page: number, pageCount: number): number[] => {
    const pages: number[] = [];

    fixture = TestBed.createComponent(FpcSidebarSectionComponent);
    fixture.componentRef.setInput('label', 'Services');
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('pageCount', pageCount);
    fixture.componentInstance.pageChange.subscribe((next) => pages.push(next));
    fixture.detectChanges();

    return pages;
  };

  it('names the group and hides the pager on a single page', () => {
    render(1, 1);

    expect(root().getAttribute('aria-label')).toBe('Services');
    expect(button('next')).toBeNull();
  });

  it('pages between the first and the last page', () => {
    const pages = render(2, 4);

    expect(root().querySelector('.fpc-sidebar-section__position')?.textContent).toBe('2 / 4');
    button('previous').click();
    button('next').click();
    expect(pages).toEqual([1, 3]);
  });

  it('disables the chevrons at the ends', () => {
    render(1, 2);
    expect(button('previous').disabled).toBe(true);
    expect(button('next').disabled).toBe(false);

    render(2, 2);
    expect(button('next').disabled).toBe(true);
  });
});
