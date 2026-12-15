import { TestBed } from '@angular/core/testing';
import type { OsImage } from '@forepath/decabill/frontend/data-access-billing-console';
import { firstValueFrom, of, throwError } from 'rxjs';

import {
  loadMergedOsImageCatalog,
  OsImagePatternsFieldComponent,
  osImagePatternsFromInput,
  osImagePatternsInputError,
  osImagePatternsLabel,
  osImagePatternsToInput,
} from './os-image-patterns-field.component';

function image(id: string, label: string): OsImage {
  return { id, providerImage: id, distribution: '', version: '', label, architectures: [] };
}

describe('os image patterns field', () => {
  it('validates free-form input', () => {
    expect(osImagePatternsInputError('')).toBeNull();
    expect(osImagePatternsInputError('ubuntu>=24.04, debian-*  ubuntu-2?.04')).toBeNull();
    expect(osImagePatternsInputError('ubuntu>=24.04, Ubuntu 24')).toBeNull();
    expect(osImagePatternsInputError('ubuntu>=lts')).toContain('ubuntu>=lts');
    expect(osImagePatternsInputError('a'.repeat(65))).toContain('64');
    expect(osImagePatternsInputError(Array.from({ length: 33 }, (_, i) => `ubuntu-${i}`).join(','))).toContain('32');
  });

  it('converts between input and stored lists', () => {
    expect(osImagePatternsFromInput(' Ubuntu>=24.04, debian-*; ubuntu>=24.04 ')).toEqual(['ubuntu>=24.04', 'debian-*']);
    expect(osImagePatternsToInput(['ubuntu>=24.04', 'debian-*'])).toBe('ubuntu>=24.04, debian-*');
    expect(osImagePatternsLabel([])).toBe('All operating systems');
    expect(osImagePatternsLabel(['debian-*'])).toBe('debian-*');
  });

  it('merges the provider catalogs, ignoring failed ones', async () => {
    const service = {
      getProviderOsImages: jest.fn((providerId: string) =>
        providerId === 'broken'
          ? throwError(() => new Error('down'))
          : of([image('ubuntu-24.04', 'Ubuntu 24.04'), { ...image('debian-11', 'Debian 11'), deprecated: true }]),
      ),
    };

    expect((await firstValueFrom(loadMergedOsImageCatalog(service, ['hetzner', 'broken']))).map((e) => e.id)).toEqual([
      'ubuntu-24.04',
    ]);
    expect(await firstValueFrom(loadMergedOsImageCatalog(service, []))).toEqual([]);
  });

  it('previews the known images the entries match', () => {
    const fixture = TestBed.createComponent(OsImagePatternsFieldComponent);

    fixture.componentRef.setInput('controlId', 'osImages');
    fixture.componentRef.setInput('catalog', [
      image('ubuntu-22.04', 'Ubuntu 22.04'),
      image('ubuntu-24.04', 'Ubuntu 24.04'),
      image('debian-12', 'Debian 12'),
    ]);
    fixture.componentInstance.text.set('ubuntu>=24.04, debian-*');
    fixture.detectChanges();

    expect(fixture.componentInstance.matches()).toEqual(['Ubuntu 24.04', 'Debian 12']);
    expect(fixture.nativeElement.textContent).toContain('Matches: Ubuntu 24.04, Debian 12');

    fixture.componentInstance.text.set('ubuntu>=lts');
    fixture.detectChanges();

    expect(fixture.componentInstance.matches()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('is not valid');
  });
});
