import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcConfirmDialogComponent } from '@forepath/shared/frontend/ui-components';

import { createTestPackage, provideMatchMedia } from '../../testing/packages.testing';

import { ConfirmPackageDialogComponent } from './confirm-package-dialog.component';

describe('ConfirmPackageDialogComponent', () => {
  const create = (change: Parameters<typeof createTestPackage>[0] = {}) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(ConfirmPackageDialogComponent);

    fixture.componentRef.setInput(
      'selected',
      createTestPackage({ signature: 'unsigned', isOfficial: false, ...change }),
    );
    fixture.detectChanges();

    return {
      fixture,
      text: document.body.textContent?.replace(/\s+/g, ' ') ?? '',
      dialog: fixture.debugElement.query(By.directive(FpcConfirmDialogComponent))
        .componentInstance as FpcConfirmDialogComponent,
    };
  };

  afterEach(() => TestBed.resetTestingModule());

  it('says plainly what a yes means', () => {
    const { text } = create();

    expect(text).toContain('It can read and change all data of all tenants, and our access checks do not limit it.');
    expect(text).toContain('Not signed');
    expect(text).toContain('abc');
    expect(text).not.toContain('without signing in');
  });

  it('names the addresses that are open to everybody, and changed files', () => {
    const { text } = create({ publicRoutes: ['GET /contributor/addon/acme/status'], signature: 'changed' });

    expect(text).toContain('GET /contributor/addon/acme/status');
    expect(text).toContain('Someone may have changed the package.');
  });

  it('confirms the files that were shown, or closes', () => {
    const { fixture, dialog } = create();
    const confirmed = jest.fn();
    const closed = jest.fn();

    fixture.componentInstance.confirmed.subscribe(confirmed);
    fixture.componentInstance.closed.subscribe(closed);
    dialog.confirmed.emit();

    expect(confirmed).toHaveBeenCalledWith('abc');
    dialog.open.set(false);
    expect(closed).toHaveBeenCalled();
  });
});
