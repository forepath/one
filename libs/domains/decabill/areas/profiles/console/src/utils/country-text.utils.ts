/** The name of a country, or its code when the list does not have it. */
export function countryText(names: ReadonlyMap<string, string>, country: string | null | undefined): string {
  const code = country?.trim();

  return code ? (names.get(code) ?? code) : $localize`:@@featureBilling-countryNotAvailable:N/A`;
}
