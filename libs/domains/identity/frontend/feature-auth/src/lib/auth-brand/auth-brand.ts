import type { SharedHeroMascotBrand } from '@forepath/shared/frontend/feature-landingpage/branding';

/** The products with brand artwork (the character, the mark stack); any other shows none. */
const AUTH_BRANDS: Record<string, SharedHeroMascotBrand> = {
  agenstra: 'agenstra',
  decabill: 'decabill',
  forepath: 'forepath',
  spirde: 'spirde',
};

/** The brand whose artwork the auth pages of `productName` show, or null for a product without one. */
export function resolveAuthBrand(productName: string): SharedHeroMascotBrand | null {
  return AUTH_BRANDS[productName.toLowerCase()] ?? null;
}
