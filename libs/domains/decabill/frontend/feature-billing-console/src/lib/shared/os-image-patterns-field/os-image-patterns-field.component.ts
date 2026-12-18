import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  MAX_OS_IMAGE_PATTERN_LENGTH,
  MAX_OS_IMAGE_PATTERNS,
  mergeOsImageCatalogs,
  normalizeOsImagePatterns,
  osImageDisplayLabel,
  osImageIdsMatchingPatterns,
  splitOsImagePatternInput,
  validateOsImagePattern,
  type OsImage,
  type ServiceTypesService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, forkJoin, map, of, type Observable } from 'rxjs';

/** First validation error of free-form compatibility input (null when valid; empty input = every image). */
export function osImagePatternsInputError(text: string | null | undefined): string | null {
  const entries = splitOsImagePatternInput(text);

  if (entries.length > MAX_OS_IMAGE_PATTERNS) {
    return $localize`:@@featureOsImagePatterns-tooMany:Enter at most ${MAX_OS_IMAGE_PATTERNS}:max: entries.`;
  }

  for (const entry of entries) {
    if (validateOsImagePattern(entry) === null) {
      continue;
    }

    if (entry.length > MAX_OS_IMAGE_PATTERN_LENGTH) {
      return $localize`:@@featureOsImagePatterns-tooLong:Entries can have at most ${MAX_OS_IMAGE_PATTERN_LENGTH}:max: characters.`;
    }

    return $localize`:@@featureOsImagePatterns-invalid:"${entry}:entry:" is not valid. Use an image id (ubuntu-26.04), a glob (ubuntu-*) or a version comparison (ubuntu>=24.04).`;
  }

  return null;
}

/** Normalized compatibility list of free-form input (invalid entries dropped; validate first). */
export function osImagePatternsFromInput(text: string | null | undefined): string[] {
  return normalizeOsImagePatterns(splitOsImagePatternInput(text));
}

/** Text shown in the input for a stored compatibility list. */
export function osImagePatternsToInput(patterns: readonly string[] | null | undefined): string {
  return (patterns ?? []).join(', ');
}

/** List / detail label of a compatibility list (empty = every image). */
export function osImagePatternsLabel(patterns: readonly string[] | null | undefined): string {
  return patterns?.length ? patterns.join(', ') : $localize`:@@featureOsImagePatterns-all:All operating systems`;
}

/** Image catalogs (non-deprecated) of the given providers; failed catalogs count as empty. */
export function loadOsImageCatalogsByProvider(
  service: Pick<ServiceTypesService, 'getProviderOsImages'>,
  providerIds: readonly string[],
): Observable<Record<string, OsImage[]>> {
  if (providerIds.length === 0) {
    return of({});
  }

  return forkJoin(
    providerIds.map((providerId) =>
      service.getProviderOsImages(providerId).pipe(
        map((images) => [providerId, images.filter((image) => !image.deprecated)] as const),
        catchError(() => of([providerId, [] as OsImage[]] as const)),
      ),
    ),
  ).pipe(map((entries) => Object.fromEntries(entries)));
}

/** Union of the image catalogs of the given providers (failed catalogs count as empty). */
export function loadMergedOsImageCatalog(
  service: Pick<ServiceTypesService, 'getProviderOsImages'>,
  providerIds: readonly string[],
): Observable<OsImage[]> {
  return loadOsImageCatalogsByProvider(service, providerIds).pipe(
    map((catalogs) => mergeOsImageCatalogs(Object.values(catalogs))),
  );
}

/**
 * "Compatible operating systems" input of scripts and addons: free-form ids, globs and version comparisons with
 * client-side validation and a live preview of the known images that match.
 */
@Component({
  selector: 'framework-os-image-patterns-field',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcFormFieldComponent, FpcFormControlComponent],
  templateUrl: './os-image-patterns-field.component.html',
})
export class OsImagePatternsFieldComponent {
  /** Raw input (comma or space separated). */
  readonly text = model<string>('');
  readonly controlId = input.required<string>();
  /** Known images (union of the provider catalogs) for the preview. */
  readonly catalog = input<readonly OsImage[]>([]);
  readonly catalogLoading = input(false);
  readonly disabled = input(false);

  readonly label = $localize`:@@featureOsImagePatterns-label:Compatible operating systems`;
  readonly placeholder = $localize`:@@featureOsImagePatterns-placeholder:e.g. ubuntu>=24.04, debian-*`;

  readonly error = computed(() => osImagePatternsInputError(this.text()));
  readonly patterns = computed(() => osImagePatternsFromInput(this.text()));
  /** Known images the entries match (labels); null while the input is invalid. */
  readonly matches = computed(() => {
    if (this.error()) {
      return null;
    }

    const catalog = this.catalog();

    return osImageIdsMatchingPatterns(
      catalog.map((image) => image.id),
      this.patterns(),
    ).map((id) => osImageDisplayLabel(id, catalog));
  });
}
