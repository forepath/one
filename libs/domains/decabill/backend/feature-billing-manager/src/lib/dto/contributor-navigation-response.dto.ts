export class ContributorNavigationEntryDto {
  /** Entry id (console route `addons/<id>` or `administration/extensions/<id>`). */
  id!: string;
  /** Fallback label (the console prefers its localized page label). */
  label!: string;
  /** Bootstrap icon name without the `bi-` prefix. */
  icon!: string;
  order!: number;
  /** Add-on module that contributes the entry. */
  moduleKey!: string;
  /** Display name of that add-on module (e.g. `Interconnect`). */
  moduleName!: string;
}

export class ContributorNavigationResponseDto {
  /** Customer add-on areas (listed in the dashboard's "Add-ons" tab). */
  customer!: ContributorNavigationEntryDto[];
  /** Administration entries (rendered in "Extensions"); always empty for customers. */
  admin!: ContributorNavigationEntryDto[];
}
