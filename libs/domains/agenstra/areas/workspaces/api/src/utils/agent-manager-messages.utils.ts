/** The message in an answer of the agent manager, if it has one. */
export function messageOf(data: unknown): string | undefined {
  return (data as { message?: string } | null | undefined)?.message;
}
