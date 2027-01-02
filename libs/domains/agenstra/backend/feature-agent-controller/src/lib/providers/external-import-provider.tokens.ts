/**
 * Nest injection token: resolves to {@link ExternalImportProviderFactory} after the import providers of installed packages are
 * registered. Those of contributors follow before the application starts.
 * Same pattern as {@code PROVISIONING_PROVIDERS} in {@link ClientsModule}.
 */
export const CONTEXT_IMPORT_PROVIDERS = 'CONTEXT_IMPORT_PROVIDERS';
