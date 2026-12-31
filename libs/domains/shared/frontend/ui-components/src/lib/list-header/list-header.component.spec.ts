import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FpcListHeaderComponent } from './list-header.component';

describe('FpcListHeaderComponent', () => {
  let fixture: ComponentFixture<FpcListHeaderComponent>;
  let host: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(FpcListHeaderComponent);
    host = fixture.nativeElement as HTMLElement;
  });

  it('renders the title and sticks by default', () => {
    fixture.componentRef.setInput('title', 'Clusters');
    fixture.detectChanges();

    expect(host.querySelector('.fpc-list-header__title-text')?.textContent?.trim()).toBe('Clusters');
    expect(host.classList).toContain('fpc-list-header--sticky');
  });

  it('can opt out of the sticky position', () => {
    fixture.componentRef.setInput('sticky', false);
    fixture.detectChanges();

    expect(host.classList).not.toContain('fpc-list-header--sticky');
  });
});
