/** The text is not well-formed XML, or contains something that is not allowed. */
export class XmlParseError extends Error {
  constructor(
    /** The problem without its place. */
    readonly reason: string,
    /** Where it is, for example `line 3`. */
    readonly locator?: string,
  ) {
    super(locator ? `${reason} (${locator})` : reason);
    this.name = 'XmlParseError';
  }
}
