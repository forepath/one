import { ENV_KEY_PATTERN, ITEM_NAME_PATTERN, SERVICE_NAME_PATTERN } from './constants';

/**
 * Value expressions of templates: `${namespace.path}` inside a string, `$${` for a literal `${`. Only a fixed set of
 * references exists (no functions, no code):
 *
 * - `env.KEY`: another env entry of the template
 * - `install.id`, `install.name`, `install.project`
 * - `service.fqdn`, `service.hostname`, `service.ipv4`, `service.ipv6`: the Decabill service the app runs on
 * - `http.<name>.fqdn`, `http.<name>.url`: hostname of an HTTP endpoint (`url` = `https://<fqdn>`)
 * - `port.<name>.hostPort`, `port.<name>.address`, `port.<name>.mode`: how a port is published
 * - `host.<service>`: stable DNS name of a compose service on the project network (`<project>-<service>`)
 * - `dep.<name>.<KEY>`: value a dependency provides (bundled or from the chosen installation)
 * - `app.outputs.<KEY>`: output of the installation that satisfies a dependency (inside `provides.app` only)
 * - `platform.acmeEmail`: the platform's Let's Encrypt contact (may be empty)
 */

const EXPRESSION_PATTERN = /\$\$\{|\$\{([^}]{1,128})\}/g;

export interface ExpressionScope {
  envKeys: ReadonlySet<string>;
  http: ReadonlySet<string>;
  ports: ReadonlySet<string>;
  services: ReadonlySet<string>;
  dependencies: ReadonlyMap<string, ReadonlySet<string>>;
  /** `app.outputs.*` is valid (dependency `provides.app`). */
  appOutputs?: boolean;
}

/** References used in a text (without the `${}`), in order. */
export function expressionReferences(text: string): string[] {
  const references: string[] = [];

  for (const match of text.matchAll(EXPRESSION_PATTERN)) {
    if (match[1] !== undefined) references.push(match[1].trim());
  }

  return references;
}

/** Problem with a reference (null when it is valid in the scope). */
export function checkReference(reference: string, scope: ExpressionScope): string | null {
  const parts = reference.split('.');
  const [namespace, first, second] = parts;
  const unknown = `unknown reference \${${reference}}`;

  switch (namespace) {
    case 'env':
      return parts.length === 2 && ENV_KEY_PATTERN.test(first ?? '') && scope.envKeys.has(first ?? '') ? null : unknown;
    case 'install':
      return parts.length === 2 && ['id', 'name', 'project'].includes(first ?? '') ? null : unknown;
    case 'service':
      return parts.length === 2 && ['fqdn', 'hostname', 'ipv4', 'ipv6'].includes(first ?? '') ? null : unknown;
    case 'http':
      return parts.length === 3 && scope.http.has(first ?? '') && ['fqdn', 'url'].includes(second ?? '')
        ? null
        : unknown;
    case 'port':
      return parts.length === 3 &&
        scope.ports.has(first ?? '') &&
        ['hostPort', 'address', 'mode'].includes(second ?? '')
        ? null
        : unknown;
    case 'host':
      return parts.length === 2 && SERVICE_NAME_PATTERN.test(first ?? '') && scope.services.has(first ?? '')
        ? null
        : unknown;
    case 'dep':
      return parts.length === 3 &&
        ITEM_NAME_PATTERN.test(first ?? '') &&
        scope.dependencies.get(first ?? '')?.has(second ?? '')
        ? null
        : unknown;
    case 'app':
      return scope.appOutputs && parts.length === 3 && first === 'outputs' && ENV_KEY_PATTERN.test(second ?? '')
        ? null
        : unknown;
    case 'platform':
      return parts.length === 2 && first === 'acmeEmail' ? null : unknown;
    default:
      return unknown;
  }
}

/** Problems of every reference in a text. */
export function checkExpressions(text: string, scope: ExpressionScope): string[] {
  return expressionReferences(text).flatMap((reference) => {
    const problem = checkReference(reference, scope);

    return problem ? [problem] : [];
  });
}

/** Thrown when a reference has no value at render time. */
export class ExpressionError extends Error {
  constructor(readonly reference: string) {
    super(`\${${reference}} has no value`);
    this.name = 'ExpressionError';
  }
}

/**
 * Replaces every reference with its value from `lookup` (exact reference string, e.g. `http.web.fqdn`). Missing
 * values throw {@link ExpressionError}; `$${` becomes a literal `${`.
 */
export function resolveExpressions(text: string, lookup: (reference: string) => string | undefined): string {
  return text.replace(EXPRESSION_PATTERN, (whole, reference: string | undefined) => {
    if (reference === undefined) return '${';

    const value = lookup(reference.trim());

    if (value === undefined) throw new ExpressionError(reference.trim());

    return value;
  });
}
