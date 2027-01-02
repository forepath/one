/** Who asked for a change, for the audit log. */
export interface ContainerActor {
  userId?: string;
  actorUserId?: string;
  asAdmin?: boolean;
}

/** Add-on that manages a project or a stack, and what it is for there. */
export interface ContainerProjectOwner {
  module: string;
  ref: string;
}

/** Add-on that manages something on a server, with the name that people see. */
export interface ContainerResourceOwner {
  module: string;
  label: string;
}

export interface OwnedProjectInput {
  name: string;
  composeYaml: string;
  env: string;
  /** Loads the images anew. */
  pull?: boolean;
  /** Replaces a project of this name that is left over from an owner that does not exist any more. */
  replaceLeftOver?: boolean;
}

export interface OwnedProject {
  name: string;
  ownerRef: string | null;
}

/** Tells which projects of an add-on are still in use, see `CONTAINER_PROJECT_OWNERS`. */
export interface ContainerProjectOwners {
  /**
   * Whether the add-on still knows one of the owners of this project on this server. What it knows on another server
   * counts as no: an owner belongs to one server for good, and a copy of its project does nothing for it here.
   */
  ownsProject(itemId: string, project: string, refs: readonly string[]): Promise<boolean>;
}
