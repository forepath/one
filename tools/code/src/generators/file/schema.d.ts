export interface FileGeneratorSchema {
  kind: string;
  name: string;
  /** Folder or Nx name of the library. */
  library: string;
  topic?: string;
}
