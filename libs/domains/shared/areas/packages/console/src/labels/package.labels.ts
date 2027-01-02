import type { InstalledPackage } from '@forepath/packages-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { PackagePageProblem } from '../types/package-page-problem.types';

export function packagePageProblemLabel(problem: PackagePageProblem): string {
  return problem === 'failed'
    ? $localize`:@@packages-pagesFailed:Its pages could not be loaded`
    : $localize`:@@packages-pagesOutdated:Its pages do not fit this version of the console. Install a newer version of the package.`;
}

export function packageStateLabel(
  { state, needsConfirmation, isRestartNeeded }: InstalledPackage,
  pageProblem?: PackagePageProblem,
): FpcTableState {
  if (isRestartNeeded) {
    return {
      label: $localize`:@@packages-restart:Starts with the next restart`,
      tone: 'info',
      icon: 'hourglass-split',
    };
  }

  if (state === 'failed') {
    return { label: $localize`:@@packages-failed:Could not be loaded`, tone: 'danger', icon: 'x-circle' };
  }

  if (state === 'waiting') {
    return { label: $localize`:@@packages-waiting:Waits for a confirmation`, tone: 'warning', icon: 'pause-circle' };
  }

  if (pageProblem) {
    return { label: packagePageProblemLabel(pageProblem), tone: 'warning', icon: 'exclamation-triangle' };
  }

  return needsConfirmation
    ? { label: $localize`:@@packages-unconfirmed:Runs unconfirmed`, tone: 'warning', icon: 'exclamation-triangle' }
    : { label: $localize`:@@packages-active:Active`, tone: 'success', icon: 'check-circle' };
}

/** Why an administrator has to decide about the package. */
export function packageSignatureLabel({ signature, isOfficial }: InstalledPackage): string {
  switch (signature) {
    case 'signed':
      return isOfficial
        ? $localize`:@@packages-signedOfficial:Signed by the makers of this application`
        : $localize`:@@packages-signedTrusted:Signed by a publisher you trust`;
    case 'unknown':
      return $localize`:@@packages-signedUnknown:Signed with an unknown key`;
    case 'changed':
      return $localize`:@@packages-signedChanged:The files do not match the signature. Someone may have changed the package.`;
    case 'unsigned':
      return $localize`:@@packages-unsigned:Not signed`;
    default:
      return '';
  }
}
