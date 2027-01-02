/** Operating systems that scripts and stacks run on, as patterns. Answered by whoever owns the scripts. */
export interface ScriptOsImagesApi {
  /** Empty when the stack is unknown or runs everywhere. */
  listForStack(stackKey: string): string[];
  /** Empty when the script is unknown or runs everywhere. */
  listForScript(scriptId: string): Promise<string[]>;
}
