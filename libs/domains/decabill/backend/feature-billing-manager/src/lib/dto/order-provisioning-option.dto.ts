import { IntegratedProvisioningService } from '../utils/cloud-init/integrated-provisioning-service';

import type { ChildAddonLinkDto } from './child-addons.dto';

export interface OrderProvisioningOptionDto {
  optionKey: string;
  type: 'integrated' | 'custom' | 'none';
  service?: IntegratedProvisioningService;
  cloudInitConfigId?: string;
  label: string;
  description?: string | null;
  /** Child addons selected together with this option; mandatory ones cannot be deselected. */
  childAddons: ChildAddonLinkDto[];
}
