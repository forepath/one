export const PINGEN_PROVIDER_TYPE = 'pingen';
export const PINGEN_NAME = 'Pingen';

/** Pingen environments: `staging` is Pingen's sandbox (letters are never printed or posted). */
export const PINGEN_ENVIRONMENTS = ['production', 'staging'] as const;

/** Pingen virtual delivery products (Pingen picks the matching product for the destination country). */
export const PINGEN_DELIVERY_PRODUCTS = ['fast', 'cheap', 'bulk', 'premium', 'registered'] as const;

export const PINGEN_PRINT_MODES = ['simplex', 'duplex'] as const;

export const PINGEN_PRINT_SPECTRUMS = ['color', 'grayscale'] as const;
