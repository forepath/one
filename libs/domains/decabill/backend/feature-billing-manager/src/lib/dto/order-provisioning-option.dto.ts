import { IntegratedProvisioningService } from '../utils/scripts/integrated-provisioning-service';

import type { ChildAddonLinkDto } from './child-addons.dto';

export interface OrderProvisioningOptionDto {
  optionKey: string;
  type: 'integrated' | 'custom' | 'none';
  service?: IntegratedProvisioningService;
  scriptId?: string;
  label: string;
  description?: string | null;
  /** Child addons selected together with this option; mandatory ones cannot be deselected. */
  childAddons: ChildAddonLinkDto[];
  /** OS images this option works on (ids, globs, comparisons). Empty = every image. */
  compatibleOsImages: string[];
}
