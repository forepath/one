import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { InstalledPackage } from '@forepath/packages-api';

import { ConfirmPackageDialogComponent } from '../../components/confirm-package-dialog/confirm-package-dialog.component';
import { PackageListComponent } from '../../components/package-list/package-list.component';
import { PackagesFacade } from '../../state/packages/packages.facade';
import { createTestPackage, provideMatchMedia } from '../../testing/packages.testing';

import { PackagesPageComponent } from './packages-page.component';

describe('PackagesPageComponent', () => {
  const create = (packages: InstalledPackage[] | null, error: string | null = null) => {
    provideMatchMedia();
    const facade = {
      packages: signal(packages),
      unconfirmedCount: signal(packages?.filter(({ needsConfirmation }) => needsConfirmation).length ?? 0),
      isConfirming: signal(false),
      error: signal(error),
      loadPackages: jest.fn(),
      confirmPackage: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [PackagesPageComponent],
      providers: [{ provide: PackagesFacade, useValue: facade }],
    });
    const fixture = TestBed.createComponent(PackagesPageComponent);

    fixture.detectChanges();

    return { fixture, facade, element: fixture.nativeElement as HTMLElement };
  };
  const hint = '[data-testid="packages-unconfirmed"]';

  it('loads the packages and only warns when there is something to decide', () => {
    const { facade, element } = create([createTestPackage()]);

    expect(facade.loadPackages).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="packages-table"]')).not.toBeNull();
    expect(element.querySelector(hint)).toBeNull();
  });

  it('asks before it confirms a package, and closes the question afterwards', () => {
    const waiting = createTestPackage({ needsConfirmation: true, state: 'waiting' });
    const { fixture, facade, element } = create([waiting]);
    const list = fixture.debugElement.query(By.directive(PackageListComponent))
      .componentInstance as PackageListComponent;
    const dialog = fixture.debugElement.query(By.directive(ConfirmPackageDialogComponent))
      .componentInstance as ConfirmPackageDialogComponent;

    expect(element.querySelector(hint)).not.toBeNull();
    expect(dialog.selected()).toBeNull();

    list.confirmRequested.emit(waiting);
    fixture.detectChanges();

    expect(dialog.selected()).toBe(waiting);
    expect(facade.confirmPackage).not.toHaveBeenCalled();

    dialog.confirmed.emit('abc');

    expect(facade.confirmPackage).toHaveBeenCalledWith('abc');

    facade.packages.set([{ ...waiting, needsConfirmation: false, isRestartNeeded: true }]);
    fixture.detectChanges();

    expect(dialog.selected()).toBeNull();
  });

  it('shows why nothing could be loaded instead of loading forever', () => {
    const { element } = create(null, 'Not allowed');

    expect(element.textContent).toContain('Not allowed');
    expect(element.querySelector('fpc-spinner')).toBeNull();
  });
});
