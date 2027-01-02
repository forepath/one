export interface HostResourcesInput {
  cpus: number;
  memoryBytes: number;
}

/** Display label of an owner module (defaults to the module key). */
export type ContainerOwnerLabelResolver = (module: string) => string;
