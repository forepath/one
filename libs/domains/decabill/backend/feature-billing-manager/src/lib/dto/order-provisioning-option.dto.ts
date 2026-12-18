import type { ChildAddonLinkDto } from './child-addons.dto';

export interface OrderProvisioningOptionDto {
  optionKey: string;
  type: 'integrated' | 'custom' | 'none';
  /** Integrated stack key (type integrated). */
  service?: string;
  scriptId?: string;
  label: string;
  description?: string | null;
  /** Child addons selected together with this option; mandatory ones cannot be deselected. */
  childAddons: ChildAddonLinkDto[];
  /** OS images this option works on (ids, globs, comparisons). Empty = every image. */
  compatibleOsImages: string[];
  /** Product config fields the integrated stack reads (type integrated only; empty otherwise). */
  productConfigFields?: string[];
  /** Supported values of the authenticationMethod product field (type integrated only). */
  authenticationMethods?: string[];
}
