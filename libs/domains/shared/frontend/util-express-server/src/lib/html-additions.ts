type HtmlAddition = () => string;

const additions = new Set<HtmlAddition>();

/** Adds something to the head of every page that this server sends. It is asked again for each page. */
export function registerHtmlAddition(addition: HtmlAddition): void {
  additions.add(addition);
}

export function addHtmlAdditions(html: string): string {
  const content = [...additions].map((addition) => addition()).join('');

  return content ? html.replace(/<\/head>/i, (end) => `${content}${end}`) : html;
}

export function clearHtmlAdditions(): void {
  additions.clear();
}
