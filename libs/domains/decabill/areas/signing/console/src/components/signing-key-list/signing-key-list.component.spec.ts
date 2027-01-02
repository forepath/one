import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SigningKeysFacade } from '../../state/signing-keys/signing-keys.facade';
import { createTestKey, createTestKeysFacade } from '../../testing/signing-keys.testing';

import { SigningKeyListComponent } from './signing-key-list.component';

describe('SigningKeyListComponent', () => {
  const create = () => {
    const facade = createTestKeysFacade();

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: SigningKeysFacade, useValue: facade }],
    });
    const fixture = TestBed.createComponent(SigningKeyListComponent);

    fixture.detectChanges();

    return { facade, fixture, element: fixture.nativeElement as HTMLElement };
  };

  it('loads the first page and shows the keys', () => {
    const { facade, fixture, element } = create();

    expect(facade.loadKeys).toHaveBeenCalledWith({ kind: null, search: undefined, limit: 25, offset: 0 });
    facade.keys.set([createTestKey()]);
    facade.total.set(1);
    fixture.detectChanges();
    expect(element.textContent).toContain('CN=Platform seal');
    expect(element.textContent).toContain('AB:CD:EF');
  });

  it('filters by kind', () => {
    const { facade, fixture, element } = create();
    const select = element.querySelector<HTMLSelectElement>('#signingKeysKind');

    if (!select) throw new Error('No field for the kind');

    select.value = 'signer';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(facade.loadKeys).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'signer', offset: 0 }));
  });

  it('copies the fingerprint', () => {
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.assign(navigator, { clipboard: { writeText } });
    const { facade, fixture, element } = create();

    facade.keys.set([createTestKey()]);
    fixture.detectChanges();
    element.querySelector<HTMLElement>('[data-testid="signing-keys-copy-k1"] button')?.click();
    expect(writeText).toHaveBeenCalledWith('AB:CD:EF');
  });
});
