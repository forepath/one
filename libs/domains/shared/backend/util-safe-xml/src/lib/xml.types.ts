export interface XmlElement {
  /** Local name (namespace prefix stripped). */
  name: string;
  /** Namespace URI resolved from `xmlns` declarations (`''` when none applies). */
  namespace: string;
  /** Attributes keyed by local name (`xmlns` declarations keep their qualified name). Null-prototype object. */
  attributes: Record<string, string>;
  children: XmlElement[];
  /** Concatenated direct text content (entities decoded, not trimmed). */
  text: string;
}

export interface XmlParseLimits {
  maxDepth: number;
  maxElements: number;
  /** Maximum input length in characters. */
  maxInputLength: number;
}
