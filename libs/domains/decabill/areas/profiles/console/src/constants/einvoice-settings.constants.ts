export const EINVOICE_BUYER_REFERENCE_MAX_LENGTH = 64;

/** Electronic address `scheme:id` (Peppol EAS code), e.g. `0088:4012345000009`; mirrors the API validation. */
export const EINVOICE_ENDPOINT_PATTERN = /^[0-9A-Z]{2,4}:[^\s]{1,128}$/;
