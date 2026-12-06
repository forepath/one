/** Escapes every character with a meaning in regular expressions, so user input can be matched literally. */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}

const SPREADSHEET_FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV / DSV exports opened in Excel, LibreOffice, Numbers): a text cell
 * starting with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with an apostrophe so it is shown as text.
 * Apply to free-text cells only; numeric columns must stay untouched.
 */
export function neutralizeSpreadsheetFormula(value: string): string {
  return SPREADSHEET_FORMULA_PREFIX.test(value) ? `'${value}` : value;
}
