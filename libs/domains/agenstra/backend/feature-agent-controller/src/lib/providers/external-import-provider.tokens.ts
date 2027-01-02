/**
 * Nest injection token: resolves to {@link ExternalImportProviderFactory} after the import providers of installed packages are
 * registered. Those of contributors follow before the application starts.
 * Same pattern as {@code INSTALLED_PROVIDERS} of the area `provisioning`.
 */
export const CONTEXT_IMPORT_PROVIDERS = 'CONTEXT_IMPORT_PROVIDERS';
