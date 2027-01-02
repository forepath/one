import { XmlParseError } from './xml-parse.error';

export function truncateName(value: string): string {
  return value.length > 40 ? `${value.slice(0, 40)}…` : value;
}

export function createXmlError(message: string, input: string, offset: number): XmlParseError {
  let line = 1;
  let index = input.indexOf('\n');

  while (index !== -1 && index < offset) {
    line += 1;
    index = input.indexOf('\n', index + 1);
  }

  return new XmlParseError(message, `line ${line}`);
}
