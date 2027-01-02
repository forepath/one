import type { ContributorPackage } from '@forepath/shared/backend/util-contributor-packages';
import type { SettingsOverridesStore } from '@forepath/shared/backend/util-settings-overrides';
import type { ModuleMetadata, Type } from '@nestjs/common';
import type { Request } from 'express';

export interface PackagesAccess {
  /** Only administrators of the installation. A package gets the same rights as our own code. */
  isAllowed(request: Request): boolean;
  userIdOf(request: Request): string | undefined;
  /** Name of the signed-in administrator, for the record. */
  nameOf(request: Request): Promise<string>;
  /** Keeps the confirmation in the log of the product, if it has one. */
  record?(confirmed: ContributorPackage, request: Request): Promise<void>;
}

export interface PackagesAreaOptions {
  controllerPath: string;
  /** Who may call the routes, as on every other controller of the product. */
  decorators: readonly ClassDecorator[];
  /** Start of the variable names, for example `DECABILL`. */
  application: string;
  /** What was found before the application started. */
  packages: readonly ContributorPackage[];
  access: Type<PackagesAccess>;
  /** Where the product keeps its settings. */
  store: Type<SettingsOverridesStore>;
  /** Modules with the store and with what `access` injects. */
  imports: NonNullable<ModuleMetadata['imports']>;
}
