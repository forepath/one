import type { ContainerConfirmation } from '../types/container-manager-tab.types';
import type { ContainerManagerContainerAction, ContainerManagerRemovableType } from '../types/container-manager.types';

/** Words of the question before a container is stopped or restarted, which interrupts it. */
export function containerActionQuestion(
  action: Exclude<ContainerManagerContainerAction, 'start'>,
  name: string,
): Omit<ContainerConfirmation, 'run'> {
  return action === 'stop'
    ? {
        title: $localize`:@@container-manager-stop:Stop container`,
        message: $localize`:@@container-manager-stopConfirm:Stop ${name}:name:? It stays stopped until it is started again (or Docker restarts it by its restart policy).`,
        confirmLabel: $localize`:@@container-manager-stopSubmit:Stop`,
        danger: true,
      }
    : {
        title: $localize`:@@container-manager-restart:Restart container`,
        message: $localize`:@@container-manager-restartConfirm:Restart ${name}:name:? It is briefly unavailable.`,
        confirmLabel: $localize`:@@container-manager-restartSubmit:Restart`,
        danger: false,
      };
}

/** Words of the question before something is removed. */
export function removeQuestion(type: ContainerManagerRemovableType, name: string): Omit<ContainerConfirmation, 'run'> {
  const titles: Record<ContainerManagerRemovableType, string> = {
    image: $localize`:@@container-manager-removeImage:Remove image`,
    volume: $localize`:@@container-manager-removeVolume:Remove volume`,
    network: $localize`:@@container-manager-removeNetwork:Remove network`,
  };

  return {
    title: titles[type],
    message:
      type === 'volume'
        ? $localize`:@@container-manager-removeVolumeConfirm:Remove the volume ${name}:name:? Its data is deleted and cannot be restored.`
        : $localize`:@@container-manager-removeConfirm:Remove ${name}:name: from the host?`,
    confirmLabel: $localize`:@@container-manager-remove:Remove`,
    danger: true,
  };
}
