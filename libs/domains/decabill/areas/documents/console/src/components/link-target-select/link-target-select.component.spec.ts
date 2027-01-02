import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LINK_TARGET_SEARCH } from '@forepath/decabill/frontend/util-contributor-host';
import { of } from 'rxjs';

import { LinkTargetSelectComponent } from './link-target-select.component';

describe('LinkTargetSelectComponent', () => {
  const search = jest.fn(() => of([{ id: 'v1', primary: 'B-AB 123', secondary: 'VW Golf' }]));

  function create(type = 'vehicle', requiresParent = false) {
    TestBed.configureTestingModule({ providers: [{ provide: LINK_TARGET_SEARCH, useValue: { search } }] });

    const fixture = TestBed.createComponent(LinkTargetSelectComponent);

    fixture.componentRef.setInput('linkType', type);
    fixture.componentRef.setInput('requiresParent', requiresParent);
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance };
  }

  beforeEach(() => search.mockClear());

  it('searches after the debounce and selects the picked option', fakeAsync(() => {
    const { fixture, component } = create();
    const picked: unknown[] = [];

    component.optionChange.subscribe((value) => picked.push(value));
    component.onSearchChange('b-ab');
    fixture.detectChanges();
    tick(300);

    expect(search).toHaveBeenCalledWith('vehicle', 'b-ab', null, 20);
    expect(component.results()).toEqual([{ id: 'v1', primary: 'B-AB 123', secondary: 'VW Golf' }]);

    component.pick(component.results()[0], new Event('mousedown'));
    fixture.detectChanges();
    expect(component.selectedId()).toBe('v1');
    expect(picked).toEqual([{ id: 'v1', primary: 'B-AB 123', secondary: 'VW Golf' }]);
    expect(fixture.nativeElement.querySelector('[data-testid="doc-link-target-chip"]')?.textContent).toContain(
      'B-AB 123',
    );

    component.clearSelection();
    expect(component.selectedId()).toBe('');
    expect(picked[1]).toBeNull();
  }));

  it('stays inactive without a parent and clears the pick when the parent changes', fakeAsync(() => {
    const { fixture, component } = create('project_ticket', true);

    expect(component.inactive()).toBe(true);

    fixture.componentRef.setInput('parentId', 'pr1');
    fixture.detectChanges();
    expect(component.inactive()).toBe(false);

    component.pick({ id: 't1', primary: 'Ticket' }, new Event('mousedown'));
    fixture.componentRef.setInput('parentId', 'pr2');
    fixture.detectChanges();
    tick(300);
    expect(component.selectedId()).toBe('');
  }));
});
