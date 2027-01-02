/** What is used of `turndown`, which has no types of its own. */
export interface MarkdownConverter {
  turndown(html: string): string;
  use(plugin: (converter: MarkdownConverter) => void): unknown;
}
