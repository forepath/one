import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcDataTableComponent } from '@forepath/shared/frontend/ui-components';

import { PACKAGE_PAGE_PROBLEMS } from '../../constants/packages.tokens';
import { createTestPackage, provideMatchMedia } from '../../testing/packages.testing';

import { PackageListComponent } from './package-list.component';

describe('PackageListComponent', () => {
  const create = (packages = [createTestPackage()]) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(PackageListComponent);

    fixture.componentRef.setInput('packages', packages);
    fixture.detectChanges();

    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      table: fixture.debugElement.query(By.directive(FpcDataTableComponent)).componentInstance as FpcDataTableComponent,
    };
  };

  it('only marks packages of the makers as official', () => {
    expect(create().element.textContent).toContain('Official');
    expect(create([createTestPackage({ isOfficial: false })]).element.textContent).not.toContain('Official');
  });

  it('says when the pages of a package are missing in this console', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: PACKAGE_PAGE_PROBLEMS, useValue: new Map([['acme', 'angular']]) }],
    });

    expect(create().element.innerHTML).toContain('Its pages do not fit this version of the console');
  });

  it('offers to confirm a package that needs it', () => {
    const { fixture, table } = create();
    const waiting = createTestPackage({ needsConfirmation: true, state: 'waiting' });
    const requested = jest.fn();

    fixture.componentInstance.confirmRequested.subscribe(requested);

    expect(table.rowMenu()?.(createTestPackage())).toEqual([]);
    expect(table.rowMenu()?.(waiting)).toHaveLength(1);

    table.rowAction.emit({ row: waiting, item: { id: 'confirm', label: '' } });

    expect(requested).toHaveBeenCalledWith(waiting);
  });
});
