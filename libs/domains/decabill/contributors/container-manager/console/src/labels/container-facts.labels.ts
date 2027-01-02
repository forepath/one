import { formatDate } from '@angular/common';
import { formatBytes } from '@forepath/decabill/frontend/ui-server-resources';
import type { FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import type {
  ContainerManagerComposeProject,
  ContainerManagerContainer,
  ContainerManagerImage,
  ContainerManagerNetwork,
  ContainerManagerVolume,
} from '../types/container-manager.types';
import { containerPortsText } from '../utils/container-ports.utils';
import { parseDockerDate, shortImageId } from '../utils/container-resources.utils';

export function containerFacts(container: ContainerManagerContainer, locale: string): FpcKeyValueItem[] {
  return [
    { key: 'state', label: $localize`:@@container-manager-factState:State`, value: container.status || null },
    { key: 'image', label: $localize`:@@container-manager-colImage:Image`, value: container.image },
    container.swarm
      ? {
          key: 'swarm',
          label: $localize`:@@container-manager-swarm-factService:Service of the swarm`,
          value: container.swarm.service,
        }
      : { key: 'compose', label: $localize`:@@container-manager-factCompose:Compose project` },
    {
      key: 'health',
      label: $localize`:@@container-manager-factHealth:Health check`,
      value: container.health ?? null,
    },
    {
      key: 'restarts',
      label: $localize`:@@container-manager-factRestarts:Restarts`,
      value: container.restartCount ?? 0,
    },
    {
      key: 'ports',
      label: $localize`:@@container-manager-factPorts:Ports`,
      value: containerPortsText(container.ports ?? []),
    },
    {
      key: 'id',
      label: $localize`:@@container-manager-factId:ID`,
      value: container.id.slice(0, 12),
      mono: true,
    },
    {
      key: 'created',
      label: $localize`:@@container-manager-factCreated:Created`,
      value: dockerDate(container.createdAt, locale),
    },
  ];
}

export function composeFacts(project: ContainerManagerComposeProject): FpcKeyValueItem[] {
  return [
    {
      key: 'running',
      label: $localize`:@@container-manager-factRunning:Running`,
      value: `${project.runningCount} / ${project.containerIds.length}`,
    },
    {
      key: 'services',
      label: $localize`:@@container-manager-factServices:Services`,
      value: project.services.join(', ') || null,
    },
    {
      key: 'workingDir',
      label: $localize`:@@container-manager-factWorkingDir:Directory`,
      value: project.workingDir,
      mono: true,
    },
    {
      key: 'configFiles',
      label: $localize`:@@container-manager-factConfigFiles:Compose files`,
      value: project.configFiles.join(', ') || null,
      mono: true,
    },
  ];
}

export function imageFacts(image: ContainerManagerImage, locale: string): FpcKeyValueItem[] {
  return [
    {
      key: 'tags',
      label: $localize`:@@container-manager-factTags:Tags`,
      value: image.tags.join(', ') || $localize`:@@container-manager-untagged:Untagged`,
    },
    { key: 'size', label: $localize`:@@container-manager-factSize:Size`, value: formatBytes(image.sizeBytes) },
    { key: 'id', label: $localize`:@@container-manager-factId:ID`, value: shortImageId(image.id), mono: true },
    {
      key: 'created',
      label: $localize`:@@container-manager-factCreated:Created`,
      value: dockerDate(image.createdAt, locale),
    },
  ];
}

export function volumeFacts(volume: ContainerManagerVolume, locale: string): FpcKeyValueItem[] {
  return [
    { key: 'driver', label: $localize`:@@container-manager-factDriver:Driver`, value: volume.driver },
    { key: 'compose', label: $localize`:@@container-manager-factCompose:Compose project` },
    {
      key: 'mountpoint',
      label: $localize`:@@container-manager-factMountpoint:Mount point`,
      value: volume.mountpoint,
      mono: true,
    },
    {
      key: 'created',
      label: $localize`:@@container-manager-factCreated:Created`,
      value: dockerDate(volume.createdAt, locale),
    },
  ];
}

export function networkFacts(network: ContainerManagerNetwork): FpcKeyValueItem[] {
  return [
    { key: 'driver', label: $localize`:@@container-manager-factDriver:Driver`, value: network.driver },
    { key: 'scope', label: $localize`:@@container-manager-factScope:Scope`, value: network.scope },
    { key: 'compose', label: $localize`:@@container-manager-factCompose:Compose project` },
    {
      key: 'subnets',
      label: $localize`:@@container-manager-factSubnets:Subnets`,
      value: network.subnets.join(', ') || null,
      mono: true,
    },
    {
      key: 'gateways',
      label: $localize`:@@container-manager-factGateways:Gateways`,
      value: network.gateways.join(', ') || null,
      mono: true,
    },
    {
      key: 'internal',
      label: $localize`:@@container-manager-factInternal:Internal`,
      value: network.internal ? $localize`:@@container-manager-yes:Yes` : $localize`:@@container-manager-no:No`,
    },
    ...(network.driver === 'overlay'
      ? [
          {
            key: 'attachable',
            label: $localize`:@@container-manager-factAttachable:Single containers can join`,
            value: network.attachable ? $localize`:@@container-manager-yes:Yes` : $localize`:@@container-manager-no:No`,
          },
        ]
      : []),
    ...(network.stack
      ? [{ key: 'stack', label: $localize`:@@container-manager-swarm-colStack:Stack`, value: network.stack }]
      : []),
    { key: 'id', label: $localize`:@@container-manager-factId:ID`, value: network.id.slice(0, 12), mono: true },
  ];
}

/** Time of Docker in the format of the console; `null` when it is unknown. */
function dockerDate(value: string | null | undefined, locale: string): string | null {
  const date = parseDockerDate(value);

  return date ? formatDate(date, 'medium', locale) : null;
}
