/**
 * Product identity of this desktop app. The bundled pages (`renderer/`: splash, title bar, settings) take their colours
 * from `renderer/brand.css`; the values here are the same tokens for the native window backgrounds, so nothing flashes
 * in another colour before a page paints. Both follow the console's palette (`ui-components/styles/brands/decabill`).
 */
export const APP_NAME = 'Decabill Billing Console';

export type Theme = 'light' | 'dark';

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

/** The console page background (`--bs-body-bg`). */
export const PAGE_BACKGROUND: Record<Theme, string> = { light: '#f0f2f5', dark: '#0f0f11' };

/** The console chrome (`--bs-tertiary-bg`, as the sidebar): title bar, splash and settings. */
export const CHROME_BACKGROUND: Record<Theme, string> = { light: '#eceff1', dark: '#141417' };

/**
 * Origins outside the configured servers the console window itself may navigate to (built in; see
 * `navigation-policy.ts`): the Stripe Checkout pages of invoice payments and the auto-billing setup. Redirects from
 * there (3-D Secure, bank pages) are followed as part of the checkout flow.
 */
export const TRUSTED_NAVIGATION_ORIGINS: readonly string[] = ['https://checkout.stripe.com'];
