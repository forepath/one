/** The body as text, empty when it cannot be read. */
export async function readResponseText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}
