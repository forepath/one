import { agenstraControllerContributorUi } from './agenstra-controller/agenstra-controller.contributor-ui';
import { agenstraManagerContributorUi } from './agenstra-manager/agenstra-manager.contributor-ui';
import { alertManagerContributorUi } from './alert-manager/alert-manager.contributor-ui';
import { antivirusContributorUi } from './antivirus/antivirus.contributor-ui';
import { applicationStoreContributorUi } from './application-store/application-store.contributor-ui';
import { awsContributorUi } from './aws.contributor-ui';
import { azureContributorUi } from './azure.contributor-ui';
import { backupManagerContributorUi } from './backup-manager/backup-manager.contributor-ui';
import { cloudflareRegistrarContributorUi } from './cloudflare-registrar.contributor-ui';
import { containerManagerContributorUi } from './container-manager/container-manager.contributor-ui';
import type { ContributorUiModule } from './contributor-ui.types';
import { dataforestContributorUi } from './dataforest.contributor-ui';
import { decabillBillingContributorUi } from './decabill-billing/decabill-billing.contributor-ui';
import { digitalOceanContributorUi } from './digital-ocean.contributor-ui';
import { dnsManagerContributorUi } from './dns-manager/dns-manager.contributor-ui';
import { domainManagerContributorUi } from './domain-manager/domain-manager.contributor-ui';
import { dynadotContributorUi } from './dynadot.contributor-ui';
import { hetznerContributorUi } from './hetzner.contributor-ui';
import { interconnectContributorUi } from './interconnect/interconnect.contributor-ui';
import { linodeContributorUi } from './linode.contributor-ui';
import { networkManagerContributorUi } from './network-manager/network-manager.contributor-ui';
import { opensrsContributorUi } from './opensrs.contributor-ui';
import { resellerInterfaceContributorUi } from './resellerinterface.contributor-ui';
import { updateManagerContributorUi } from './update-manager/update-manager.contributor-ui';
import { vultrContributorUi } from './vultr.contributor-ui';

/** Compile-time first-party contributor UI. Unknown Angular bundles cannot be loaded at runtime. */
export const FIRST_PARTY_CONTRIBUTOR_UI_MODULES: readonly ContributorUiModule[] = [
  hetznerContributorUi,
  digitalOceanContributorUi,
  vultrContributorUi,
  linodeContributorUi,
  awsContributorUi,
  azureContributorUi,
  dataforestContributorUi,
  opensrsContributorUi,
  dynadotContributorUi,
  resellerInterfaceContributorUi,
  cloudflareRegistrarContributorUi,
  containerManagerContributorUi,
  dnsManagerContributorUi,
  domainManagerContributorUi,
  antivirusContributorUi,
  updateManagerContributorUi,
  networkManagerContributorUi,
  interconnectContributorUi,
  applicationStoreContributorUi,
  backupManagerContributorUi,
  alertManagerContributorUi,
  agenstraControllerContributorUi,
  agenstraManagerContributorUi,
  decabillBillingContributorUi,
];
