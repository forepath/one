/** States of a task whose container runs or may start. */
export const LIVE_TASK_STATES = 'Assigned|Accepted|Preparing|Ready|Starting|Running';

export const SWARM_MTU_OPTION = 'com.docker.network.driver.mtu';

export const SWARM_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
