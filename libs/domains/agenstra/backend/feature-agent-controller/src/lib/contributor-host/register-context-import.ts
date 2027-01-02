import { contextImport, type ExternalContextImportProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { accept, type ContributionHost } from '@forepath/shared/backend/util-contributors';

import { ExternalImportProviderFactory } from '../providers/external-import-provider.factory';

function registerContextImport({ registration, get }: ContributionHost, provider: ExternalContextImportProvider): void {
  const factory = get(ExternalImportProviderFactory);

  // A package from DYNAMIC_CONTEXT_IMPORT_PROVIDERS may replace a built-in import.
  if (!factory.hasProvider(registration.key)) {
    factory.registerProvider(provider);
  }
}

/** An import brings tickets and knowledge into workspaces. */
export const acceptContextImports = accept(contextImport, registerContextImport);
