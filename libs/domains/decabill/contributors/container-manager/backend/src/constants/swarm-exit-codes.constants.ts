/** Exit code of {@link swarmNetworkRemoveScript}: something still uses the network. */
export const SWARM_NETWORK_IN_USE_EXIT_CODE = 47;

/** The host is in a swarm already (init and join refuse to touch it). */
export const SWARM_EXISTS_EXIT_CODE = 43;

/** The stack file is not valid; nothing was deployed. */
export const SWARM_STACK_INVALID_EXIT_CODE = 3;

/** Containers of a removed stack still stop. */
export const SWARM_STACK_STOPPING_EXIT_CODE = 44;

/** A network of another stack that the stack needs does not exist (yet); nothing was changed. */
export const SWARM_STACK_WAITING_EXIT_CODE = 46;

/** Exit code: what has the name of the stack does not belong to the add-on. */
export const SWARM_STACK_FOREIGN_EXIT_CODE = 48;

/** Exit code of the same scripts when only some services belong to somebody else: the stack is still there. */
export const SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE = 49;

/** Nothing to recover: the managers have a majority (again). */
export const SWARM_RECOVER_WORKING_EXIT_CODE = 50;

/** The server cannot recover the swarm: it is no manager of it (any more). */
export const SWARM_RECOVER_NO_MANAGER_EXIT_CODE = 51;

/** Docker has not stopped the manager of a demoted server yet. */
export const SWARM_STILL_MANAGER_EXIT_CODE = 52;

/** Exit code of {@link swarmRecoverScript} when Docker may have started the swarm again, but has no leader yet. */
export const SWARM_RECOVER_PENDING_EXIT_CODE = 54;

/** Exit code of {@link swarmRecoverScript} when it was not to start the swarm and nothing was changed. */
export const SWARM_RECOVER_NOT_STARTED_EXIT_CODE = 55;

/** A former manager has given up what it knew, or takes part in the recovered swarm already. */
export const SWARM_TAKEN_BACK_EXIT_CODE = 53;

/** The folder is still being deleted in the background. */
export const SWARM_VOLUME_DELETING_EXIT_CODE = 71;

/** As SSH reports it. */
export const UNREACHABLE_EXIT_CODE = 255;
