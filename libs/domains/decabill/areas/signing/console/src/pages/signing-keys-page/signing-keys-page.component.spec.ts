import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { FpcConfirmDialogComponent } from '@forepath/shared/frontend/ui-components';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { Subject } from 'rxjs';

import { SigningKeysFacade } from '../../state/signing-keys/signing-keys.facade';
import { createTestKeysFacade } from '../../testing/signing-keys.testing';

import { SigningKeysPageComponent } from './signing-keys-page.component';

describe('SigningKeysPageComponent', () => {
  const live = new Subject<void>();
  const create = () => {
    const facade = createTestKeysFacade();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SigningKeysFacade, useValue: facade },
        { provide: LiveConnection, useValue: { watch: () => live } },
      ],
    });
    const fixture = TestBed.createComponent(SigningKeysPageComponent);

    fixture.detectChanges();

    const click = (id: string) => {
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"] button`)?.click();
      fixture.detectChanges();
    };

    return {
      facade,
      fixture,
      click,
      dialog: fixture.debugElement.query(By.directive(FpcConfirmDialogComponent))
        .componentInstance as FpcConfirmDialogComponent,
    };
  };

  it('replaces the key of the platform after a confirmation', () => {
    const { facade, fixture, click, dialog } = create();

    click('signing-keys-rotate');
    expect(dialog.open()).toBe(true);
    expect(facade.rotatePlatformKey).not.toHaveBeenCalled();

    dialog.confirmed.emit();
    expect(facade.rotatePlatformKey).toHaveBeenCalled();
    facade.isRotating.set(true);
    fixture.detectChanges();
    expect(dialog.open()).toBe(true);
    facade.isRotating.set(false);
    fixture.detectChanges();
    expect(dialog.open()).toBe(false);
  });

  it('downloads the root certificates', () => {
    const { facade, click } = create();

    click('signing-keys-download-roots');
    expect(facade.downloadRootCertificates).toHaveBeenCalled();
  });

  it('loads in the background when keys have changed', () => {
    const { facade } = create();

    live.next();
    expect(facade.reloadKeys).toHaveBeenCalledTimes(1);
  });
});
