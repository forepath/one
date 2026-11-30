// Interceptor entry: import from `@forepath/decabill/frontend/data-access-billing-console/interceptors`
// in apps that need only the tenant interceptor, so non-optimized (development) builds do not
// pull in the billing console state layer and, through it, the identity feature screens.
export * from './lib/interceptors/tenant.interceptor';
