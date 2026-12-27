import type { DatacenterCity } from '@forepath/shared/frontend/util-provisioning-geography';

export function cityName(city: DatacenterCity, locale: string): string {
  return (locale.startsWith('de') && city.nameDe) || city.name;
}

export function countryName(code: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
}

/** `Nuremberg, Germany` / `Nürnberg, Deutschland`. */
export function cityLabel(city: DatacenterCity, locale: string): string {
  const name = cityName(city, locale);
  const country = countryName(city.country, locale);

  return name === country ? name : `${name}, ${country}`;
}
