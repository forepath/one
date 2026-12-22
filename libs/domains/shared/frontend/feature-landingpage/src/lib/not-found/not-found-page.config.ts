import type { SharedHeroMascotBrand } from '../hero-mascot/hero-mascot.component';

export const SHARED_NOT_FOUND_PAGE_DATA_KEY = 'notFoundPage';

export interface SharedNotFoundPageConfig {
  /** The brand whose mark stack and character the hero shows. */
  brand: SharedHeroMascotBrand;
}
