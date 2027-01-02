import * as ts from 'typescript';

interface Entry {
  /** Property of the registration, such as `providers`. */
  property: string;
  /** Name that is imported and entered. */
  name: string;
  /** Import path, relative to the registration. */
  from: string;
  /** The property holds this one value instead of a list. */
  single?: boolean;
}

function findRegistration(source: ts.SourceFile): ts.ObjectLiteralExpression | undefined {
  const exported = source.statements.find(ts.isExportAssignment)?.expression;
  const argument = exported && ts.isCallExpression(exported) ? exported.arguments[0] : undefined;

  return argument && ts.isObjectLiteralExpression(argument) ? argument : undefined;
}

const insertAt = (text: string, position: number, added: string): string =>
  text.slice(0, position) + added + text.slice(position);

function addImport(text: string, { name, from }: Entry): string {
  const source = ts.createSourceFile('registration.ts', text, ts.ScriptTarget.Latest, true);
  const imports = source.statements.filter(ts.isImportDeclaration);
  const pathOf = (node: ts.ImportDeclaration): string => (node.moduleSpecifier as ts.StringLiteral).text;
  const relative = imports.filter((node) => pathOf(node).startsWith('.'));
  const line = `import { ${name} } from '${from}';\n`;

  if (relative.length === 0) {
    const end = imports.at(-1)?.getEnd();

    return end === undefined ? `${line}\n${text}` : insertAt(text, end, `\n\n${line.trimEnd()}`);
  }

  // Lint wants them in alphabetical order.
  const next = relative.find((node) => pathOf(node).toLowerCase() > from.toLowerCase());

  return next
    ? insertAt(text, next.getStart(), line)
    : insertAt(text, relative[relative.length - 1].getEnd(), `\n${line.trimEnd()}`);
}

/**
 * Enters a class or a value in the registration of an area or contributor. Returns `undefined` if the list is not
 * written in the registration itself, so that the caller can tell the person.
 */
export function addToRegistration(text: string, entry: Entry): string | undefined {
  const source = ts.createSourceFile('registration.ts', text, ts.ScriptTarget.Latest, true);
  const registration = findRegistration(source);

  if (!registration) {
    return undefined;
  }

  const property = registration.properties.find(
    (candidate): candidate is ts.PropertyAssignment =>
      ts.isPropertyAssignment(candidate) && candidate.name.getText(source) === entry.property,
  );

  if (!property) {
    const value = entry.single ? entry.name : `[${entry.name}]`;
    const last = registration.properties.at(-1);
    const position = last ? last.getEnd() : registration.getStart(source) + 1;

    return addImport(insertAt(text, position, `${last ? ',' : ''}\n  ${entry.property}: ${value}`), entry);
  }

  const list = property.initializer;

  if (entry.single || !ts.isArrayLiteralExpression(list)) {
    return undefined;
  }

  if (list.elements.some((element) => element.getText(source) === entry.name)) {
    return text;
  }

  const last = list.elements.at(-1);
  const position = last ? last.getEnd() : list.getStart(source) + 1;

  return addImport(insertAt(text, position, `${last ? ', ' : ''}${entry.name}`), entry);
}
