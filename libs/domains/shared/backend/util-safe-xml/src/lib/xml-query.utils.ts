import type { XmlElement } from './xml.types';

/** Follows a path of local names (first match at each level). An empty path returns `el` itself. */
export function child(el: XmlElement | undefined, ...path: string[]): XmlElement | undefined {
  let current = el;

  for (const name of path) {
    if (!current) {
      return undefined;
    }

    current = current.children.find((candidate) => candidate.name === name);
  }

  return current;
}

/** All direct children of `el` with the given local name. */
export function children(el: XmlElement | undefined, name: string): XmlElement[] {
  return el ? el.children.filter((candidate) => candidate.name === name) : [];
}

/** Trimmed text of the element at `path`, or `undefined` when missing or empty. */
export function textAt(el: XmlElement | undefined, ...path: string[]): string | undefined {
  const text = child(el, ...path)?.text.trim();

  return text ? text : undefined;
}

/** Attribute value by local name. */
export function attributeOf(el: XmlElement | undefined, name: string): string | undefined {
  if (!el || !Object.prototype.hasOwnProperty.call(el.attributes, name)) {
    return undefined;
  }

  return el.attributes[name];
}
