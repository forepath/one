import { integer, objectId } from './swarm-script-values.utils';

export function swarmServiceScaleScript(serviceId: string, replicas: number): string {
  return `docker service scale --detach ${objectId(serviceId)}=${integer(replicas, 0, 10_000)} >/dev/null`;
}

export function swarmServiceRestartScript(serviceId: string): string {
  return `docker service update --detach --force ${objectId(serviceId)} >/dev/null`;
}

export function swarmServiceLogsScript(serviceId: string, tail: number): string {
  // Docker keeps waiting for nodes that do not answer.
  return `timeout 20 docker service logs --timestamps --tail ${integer(tail, 1, 1000)} ${objectId(serviceId)} 2>&1; R=$?; [ $R -eq 124 ] || exit $R`;
}
