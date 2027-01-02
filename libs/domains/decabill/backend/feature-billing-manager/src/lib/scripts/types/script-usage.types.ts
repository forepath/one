/** Which plans offer a script. Answered by whoever owns the plans. */
export interface ScriptUsageApi {
  /** Refuses with 400 while an active plan offers the script. */
  assertNotOffered(scriptId: string): Promise<void>;
  /** Refuses with 400 when an active plan with the script would have no operating system left to choose. */
  assertPlansStayOrderable(scriptId: string, compatibleOsImages: readonly string[]): Promise<void>;
}
