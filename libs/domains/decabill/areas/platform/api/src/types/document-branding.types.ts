/** Logo and color printed on documents. */
export interface DocumentBranding {
  /** The logo as a base64 `data:` URI. Without one, no logo is printed. */
  logoDataUri?: string;
  /** `#rrggbb` for lines and the heads of tables. */
  accentColor: string;
}
