import { SWARM_VOLUME_NODE_LABEL_PREFIX, SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';

export function volumeDirectory(id: string): string {
  return `${SWARM_VOLUMES_DIR}/${id}`;
}

/** Docker name of a volume; holds the id, so no other volume can have it. */
export function volumeDockerName(id: string): string {
  return `dcb_${id.replaceAll('-', '')}`;
}

export function volumeNodeLabel(id: string): string {
  return `${SWARM_VOLUME_NODE_LABEL_PREFIX}${id}`;
}

export function volumeConstraint(id: string): string {
  return `node.labels.${volumeNodeLabel(id)}==1`;
}
