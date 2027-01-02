/** Messages to the person in front of the console. They stay in the notification center. */
export interface NotifyApi {
  success(message: string): string;
  info(message: string): string;
  warning(message: string): string;
  /** Takes a text or an error of a request, whose message of the server is shown. */
  error(error: unknown, options?: { fallback?: string }): string;
}

export interface ClipboardApi {
  /** Copies a text and says whether it worked. */
  copy(text: string | null | undefined): Promise<boolean>;
}
