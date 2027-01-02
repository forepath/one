import { Injectable, inject } from '@angular/core';
import {
  providersForKnownModelPicker,
  unusedBuiltinProviders,
  type OpencodeBuiltinProvider,
} from '@forepath/agenstra/shared/util-opencode-providers';
import { map, type Observable } from 'rxjs';

import { CATALOG_SEARCH_LIMIT } from '../../constants/editor.constants';
import { ConfigurationFacade } from '../../state/configuration/configuration.facade';
import type { ProviderSearchField, CatalogOption } from '../../types/editor.types';
import { builtinProviderLabel, normalizeCatalogProvider } from '../../utils/catalog.utils';
import { CatalogStore } from '../configuration-editor/catalog.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { ProvidersStore } from '../providers-section/providers.store';

import { CatalogSearchStore } from './catalog-search.store';

/** Search in the providers of the catalog. */
@Injectable()
export class ProviderSearchStore extends CatalogSearchStore<OpencodeBuiltinProvider, ProviderSearchField> {
  private readonly facade = inject(ConfigurationFacade);
  private readonly catalog = inject(CatalogStore);
  private readonly draft = inject(DraftStore);
  private readonly providers = inject(ProvidersStore);

  describe(provider: OpencodeBuiltinProvider): CatalogOption {
    return { key: provider.id, label: builtinProviderLabel(provider) };
  }

  protected searchCatalog(term: string): Observable<OpencodeBuiltinProvider[]> {
    return this.facade
      .searchProviders(term, CATALOG_SEARCH_LIMIT)
      .pipe(map((providers) => providers.map((provider) => normalizeCatalogProvider(provider))));
  }

  protected keepItems(providers: readonly OpencodeBuiltinProvider[]): void {
    this.catalog.keepProviders(providers);
  }

  protected filterFor(
    field: ProviderSearchField,
    providers: readonly OpencodeBuiltinProvider[],
  ): readonly OpencodeBuiltinProvider[] {
    switch (field) {
      case 'override': {
        const used = new Set(this.providers.providerEntries().map(({ key }) => key));

        return providers.filter(({ id }) => !used.has(id));
      }

      case 'enabled_providers':
      case 'disabled_providers':
        return unusedBuiltinProviders(providers, this.draft.stringListItems(field));
      case 'model_allow':
      case 'model_deny':
        return providersForKnownModelPicker(
          providers,
          this.draft.stringListItems('enabled_providers'),
          this.draft.stringListItems('disabled_providers'),
          this.draft.stringListItems(field),
        );
    }
  }
}
