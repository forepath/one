import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

import {
  APP_NAME_PATTERN,
  APP_STORE_API_VERSION,
  APP_STORE_LIMITS,
  CATEGORY_PATTERN,
  ENV_KEY_PATTERN,
  HOST_PREPARATIONS,
  ITEM_NAME_PATTERN,
  LINT_EXCEPTION_RULES,
  PORT_MODES,
  SERVICE_NAME_PATTERN,
  TEMPLATE_MODULES,
  TEMPLATE_TARGETS,
  type TemplateTarget,
} from './constants';
import { localizedTextSchema } from './text';
import { isSemVer, isValidRange } from './version';

const semver = z.string().max(64).refine(isSemVer, 'must be a semantic version (1.2.3)');
const range = z.string().max(128).refine(isValidRange, 'must be a version range (>=1.0.0 <2.0.0)');
const envKey = z.string().regex(ENV_KEY_PATTERN, 'must be an upper-case env key');
const itemName = z.string().regex(ITEM_NAME_PATTERN, 'must be a lower-case name');
const serviceName = z.string().regex(SERVICE_NAME_PATTERN, 'must be a compose service name');
const appName = z.string().regex(APP_NAME_PATTERN, 'must be a lower-case app name');
/** OS image compatibility patterns (`ubuntu>=22.04`, `debian-*`); validated again by the billing manager. */
const osImagePattern = z
  .string()
  .regex(/^[a-z0-9.*?-]+(?:(?:>=|<=|>|<|=)[0-9][0-9.]*)?$/)
  .max(64);
const httpsUrl = z
  .string()
  .max(512)
  .regex(/^https:\/\/[^\s"'<>]+$/, 'must be an https URL');
/**
 * Template expressions inside values (`${env.KEY}`, `${http.web.fqdn}`). Checked in depth by
 * {@link validateExpressions}; here only the size.
 */
const expressionString = z.string().max(APP_STORE_LIMITS.envValueChars);

// ---- repository.yaml ----

export const repositoryFileSchema = z
  .object({
    apiVersion: z.literal(APP_STORE_API_VERSION),
    kind: z.literal('Repository'),
    name: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    title: localizedTextSchema,
    homepage: httpsUrl.optional(),
    reportUrl: httpsUrl.optional(),
  })
  .strict();

export type RepositoryFile = z.infer<typeof repositoryFileSchema>;

// ---- apps/<app>/app.yaml ----

export const appFileSchema = z
  .object({
    apiVersion: z.literal(APP_STORE_API_VERSION),
    kind: z.literal('Application'),
    name: appName,
    title: localizedTextSchema,
    summary: localizedTextSchema,
    categories: z.array(z.string().regex(CATEGORY_PATTERN)).max(8).default([]),
    /** SPDX licence id of the application (checked against the OSI allowlist by the lint). */
    license: z.string().min(1).max(64),
    homepage: httpsUrl.optional(),
    source: httpsUrl.optional(),
    publisher: z.string().min(1).max(128).optional(),
    /** `icon.svg` next to app.yaml (optional). */
    icon: z.literal('icon.svg').optional(),
    /** System apps are installed by the store itself (e.g. the shared ingress) and hidden from the catalog grid. */
    role: z.enum(['app', 'ingress']).default('app'),
    deprecated: z.string().max(500).optional(),
  })
  .strict();

export type AppFile = z.infer<typeof appFileSchema>;

// ---- apps/<app>/<version>/manifest.yaml ----

const envOptionSchema = z.object({ value: z.string().max(256), label: localizedTextSchema.optional() }).strict();
const generateSchema = z
  .object({
    length: z.number().int().min(8).max(128).default(32),
    /** `alnum`: A-Z a-z 0-9; `hex`; `base64url` (A-Z a-z 0-9 - _); `safe`: alnum plus `-_.~+=@%` (no quotes, `$`). */
    charset: z.enum(['alnum', 'hex', 'base64url', 'safe']).default('alnum'),
  })
  .strict();

export const envEntrySchema = z
  .object({
    key: envKey,
    label: localizedTextSchema.optional(),
    description: localizedTextSchema.optional(),
    type: z
      .enum(['string', 'password', 'text', 'integer', 'boolean', 'enum', 'email', 'url', 'hostname'])
      .default('string'),
    /** Static default (may contain expressions). */
    default: expressionString.optional(),
    /** Computed value: never asked for, always derived (expressions). */
    value: expressionString.optional(),
    /** Random value created once at install time and kept (regenerate on purpose only). */
    generate: generateSchema.optional(),
    options: z.array(envOptionSchema).max(50).optional(),
    required: z.boolean().default(false),
    /** Masked in the console and never sent in webhooks or logs. */
    secret: z.boolean().default(false),
    /** `always`: store form; `advanced`: folded away; `never`: not editable (computed or generated only). */
    editable: z.enum(['always', 'advanced', 'never']).optional(),
    pattern: z.string().max(APP_STORE_LIMITS.patternChars).optional(),
    minLength: z.number().int().min(0).max(APP_STORE_LIMITS.envValueChars).optional(),
    maxLength: z.number().int().min(1).max(APP_STORE_LIMITS.envValueChars).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    /** Shown (and required) only when another entry has the given value. */
    when: z
      .object({ key: envKey, equals: z.string().max(256) })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    const sources = [entry.value !== undefined, entry.generate !== undefined].filter(Boolean).length;

    if (sources > 1) {
      ctx.addIssue({ code: 'custom', message: `${entry.key}: use either value or generate` });
    }

    if (entry.type === 'enum' && !entry.options?.length) {
      ctx.addIssue({ code: 'custom', message: `${entry.key}: enum entries need options` });
    }

    if (entry.pattern !== undefined) {
      try {
        new RegExp(entry.pattern);
      } catch {
        ctx.addIssue({ code: 'custom', message: `${entry.key}: invalid pattern` });
      }
    }
  });

export type EnvEntry = z.infer<typeof envEntrySchema>;

export const portSchema = z
  .object({
    name: itemName,
    service: serviceName,
    target: z.number().int().min(1).max(65535),
    protocol: z.enum(['tcp', 'udp']).default('tcp'),
    label: localizedTextSchema.optional(),
    description: localizedTextSchema.optional(),
    modes: z.array(z.enum(PORT_MODES)).min(1).default(['private', 'localhost', 'address', 'public']),
    default: z.enum(PORT_MODES).default('private'),
    /** Default host port (the customer may choose another one). */
    hostPort: z.number().int().min(1).max(65535).optional(),
    /**
     * Consecutive ports from `target` on (media streams of telephony). A range keeps its numbers on the server,
     * because the application announces them to the other side; Docker starts a process per port, hence the limit.
     */
    // No default: manifests stored before ranges existed have no `count` either.
    count: z.number().int().min(1).max(APP_STORE_LIMITS.portsPerRange).optional(),
  })
  .strict()
  .superRefine((port, ctx) => {
    if ((port.count ?? 1) > 1 && port.hostPort !== undefined && port.hostPort !== port.target) {
      ctx.addIssue({ code: 'custom', message: `port ${port.name}: a range keeps its numbers (hostPort = target)` });
    }

    if (port.target + (port.count ?? 1) - 1 > 65535) {
      ctx.addIssue({ code: 'custom', message: `port ${port.name}: the range ends above 65535` });
    }

    if (!port.modes.includes(port.default)) {
      ctx.addIssue({ code: 'custom', message: `port ${port.name}: default mode must be one of its modes` });
    }
  });

export type TemplatePort = z.infer<typeof portSchema>;

export const httpSchema = z
  .object({
    name: itemName,
    service: serviceName,
    port: z.number().int().min(1).max(65535),
    label: localizedTextSchema.optional(),
    /** `required`: the app needs a hostname; `optional`: the customer may leave HTTP exposure off. */
    hostname: z.enum(['required', 'optional']).default('required'),
    pathPrefix: z
      .string()
      .regex(/^\/[A-Za-z0-9._~/-]{0,127}$/)
      .optional(),
  })
  .strict();

export type TemplateHttp = z.infer<typeof httpSchema>;

export const dependencySchema = z
  .object({
    name: itemName,
    /** Template the dependency can be satisfied by (an installation of it on the same service). */
    app: appName,
    version: range.optional(),
    label: localizedTextSchema.optional(),
    /** Services and volumes of this compose file that provide the dependency when it is bundled. */
    bundled: z
      .object({
        services: z.array(serviceName).min(1).max(16),
        volumes: z
          .array(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/))
          .max(16)
          .default([]),
      })
      .strict()
      .optional(),
    default: z.enum(['bundled', 'app']).default('bundled'),
    /** Values the dependency provides as `${dep.<name>.<KEY>}`, per mode. */
    provides: z
      .record(envKey, z.object({ bundled: expressionString.optional(), app: expressionString.optional() }).strict())
      .default({}),
  })
  .strict()
  .superRefine((dependency, ctx) => {
    if (dependency.default === 'bundled' && !dependency.bundled) {
      ctx.addIssue({
        code: 'custom',
        message: `dependency ${dependency.name}: bundled default without bundled services`,
      });
    }
  });

export type TemplateDependency = z.infer<typeof dependencySchema>;

export const outputSchema = z
  .object({
    key: envKey,
    label: localizedTextSchema.optional(),
    value: expressionString,
    secret: z.boolean().default(false),
  })
  .strict();

export type TemplateOutput = z.infer<typeof outputSchema>;

export const updateStepSchema = z
  .object({
    name: z.string().min(1).max(128),
    /** `before`: on the running (old) project, before the new files are applied; `after`: on the new one. */
    phase: z.enum(['before', 'after']),
    service: serviceName,
    command: z.array(z.string().max(512)).min(1).max(32),
  })
  .strict();

export const lintExceptionSchema = z
  .object({
    rule: z.enum(LINT_EXCEPTION_RULES),
    service: serviceName,
    reason: z.string().min(10).max(500),
  })
  .strict();

export const manifestSchema = z
  .object({
    apiVersion: z.literal(APP_STORE_API_VERSION),
    kind: z.literal('ApplicationTemplate'),
    name: appName,
    version: semver,
    appVersion: z.string().min(1).max(64),
    channel: z.enum(['stable', 'beta']).default('stable'),
    releaseNotes: localizedTextSchema.optional(),
    deprecated: z.string().max(500).optional(),
    minDecabill: semver.optional(),
    /**
     * Where the version can be installed; missing: single servers only. Never part of index.yaml: released Decabill
     * versions skip a version with this key, but would refuse a whole index with an unknown one.
     */
    targets: z.array(z.enum(TEMPLATE_TARGETS)).min(1).max(TEMPLATE_TARGETS.length).optional(),
    compatibleOsImages: z.array(osImagePattern).max(32).optional(),
    requires: z
      .object({
        modules: z.array(z.enum(TEMPLATE_MODULES)).max(4).default([]),
        host: z.array(z.enum(HOST_PREPARATIONS)).max(4).default([]),
      })
      .strict()
      .default({ modules: [], host: [] }),
    resources: z
      .object({
        minMemoryMb: z.number().int().min(0).max(1_048_576).optional(),
        minCpus: z.number().min(0).max(512).optional(),
        minDiskGb: z.number().int().min(0).max(65_536).optional(),
      })
      .strict()
      .optional(),
    env: z.array(envEntrySchema).max(APP_STORE_LIMITS.envEntries).default([]),
    ports: z.array(portSchema).max(32).default([]),
    http: z.array(httpSchema).max(16).default([]),
    dependencies: z.array(dependencySchema).max(8).default([]),
    networks: z
      .object({
        /** Customers may attach the services to existing Docker networks (e.g. overlay or interconnect). */
        attachExternal: z.boolean().default(true),
        /** Services joined to attached networks (default: every service). */
        services: z.array(serviceName).max(32).optional(),
      })
      .strict()
      .default({ attachExternal: true }),
    outputs: z.array(outputSchema).max(32).default([]),
    updates: z
      .object({
        from: range.optional(),
        steps: z.array(updateStepSchema).max(16).default([]),
      })
      .strict()
      .default({ steps: [] }),
    exceptions: z.array(lintExceptionSchema).max(16).default([]),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    const unique = (label: string, values: string[]) => {
      const seen = new Set<string>();

      for (const value of values) {
        if (seen.has(value)) ctx.addIssue({ code: 'custom', message: `duplicate ${label} ${value}` });

        seen.add(value);
      }
    };

    unique('target', manifest.targets ?? []);
    unique(
      'env key',
      manifest.env.map((entry) => entry.key),
    );
    unique(
      'port',
      manifest.ports.map((port) => port.name),
    );
    unique(
      'http endpoint',
      manifest.http.map((entry) => entry.name),
    );
    unique(
      'dependency',
      manifest.dependencies.map((entry) => entry.name),
    );
    unique(
      'output',
      manifest.outputs.map((entry) => entry.key),
    );

    const hostPorts = manifest.ports.flatMap((port) =>
      port.hostPort !== undefined ? [`${port.hostPort}/${port.protocol}`] : [],
    );

    unique('host port', hostPorts);
  });

export type TemplateManifest = z.infer<typeof manifestSchema>;

/** Where a version can be installed. */
export function templateTargets(manifest: Pick<TemplateManifest, 'targets'>): TemplateTarget[] {
  return manifest.targets ?? ['server'];
}

// ---- index.yaml (built and signed by the repository's CI) ----

const sha256 = z.string().regex(/^[a-f0-9]{64}$/, 'must be a sha256 hex digest');
const filePath = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);

export const indexVersionSchema = z
  .object({
    version: semver,
    appVersion: z.string().min(1).max(64),
    channel: z.enum(['stable', 'beta']).default('stable'),
    deprecated: z.string().max(500).optional(),
    minDecabill: semver.optional(),
    /** Every file of the version folder with its sha256 (manifest.yaml and compose.yaml required). */
    files: z.record(filePath, sha256),
  })
  .strict()
  .superRefine((version, ctx) => {
    for (const required of ['manifest.yaml', 'compose.yaml']) {
      if (!version.files[required])
        ctx.addIssue({ code: 'custom', message: `${version.version}: ${required} missing` });
    }
  });

export const indexAppSchema = z
  .object({
    name: appName,
    title: localizedTextSchema,
    summary: localizedTextSchema,
    categories: z.array(z.string().regex(CATEGORY_PATTERN)).max(8).default([]),
    license: z.string().min(1).max(64),
    homepage: httpsUrl.optional(),
    source: httpsUrl.optional(),
    publisher: z.string().min(1).max(128).optional(),
    role: z.enum(['app', 'ingress']).default('app'),
    deprecated: z.string().max(500).optional(),
    /** sha256 of `apps/<app>/icon.svg` when the app has one. */
    icon: sha256.optional(),
    versions: z.array(indexVersionSchema).min(1).max(APP_STORE_LIMITS.versionsPerApp),
  })
  .strict();

export const indexSchema = z
  .object({
    apiVersion: z.literal(APP_STORE_API_VERSION),
    kind: z.literal('RepositoryIndex'),
    repository: z.object({ name: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/), title: localizedTextSchema }).strict(),
    /** Build time; Decabill refuses an index older than the one it has (rollback protection). */
    generatedAt: z.string().datetime({ offset: true }),
    apps: z.array(indexAppSchema).max(APP_STORE_LIMITS.apps),
    /** Versions withdrawn by the publisher (hidden; installations get flagged). */
    takedowns: z
      .array(
        z
          .object({
            app: appName,
            versions: z.union([z.literal('*'), z.array(semver).min(1)]),
            reason: z.string().min(1).max(500),
          })
          .strict(),
      )
      .max(500)
      .default([]),
  })
  .strict()
  .superRefine((index, ctx) => {
    const seen = new Set<string>();

    for (const app of index.apps) {
      if (seen.has(app.name)) ctx.addIssue({ code: 'custom', message: `duplicate app ${app.name}` });

      seen.add(app.name);

      const versions = new Set<string>();

      for (const version of app.versions) {
        if (versions.has(version.version)) {
          ctx.addIssue({ code: 'custom', message: `${app.name}: duplicate version ${version.version}` });
        }

        versions.add(version.version);
      }
    }
  });

export type RepositoryIndex = z.infer<typeof indexSchema>;
export type RepositoryIndexApp = z.infer<typeof indexAppSchema>;
export type RepositoryIndexVersion = z.infer<typeof indexVersionSchema>;

// ---- parsing ----

/** Thrown for unreadable or invalid repository documents (message lists the problems). */
export class TemplateFormatError extends Error {
  constructor(
    message: string,
    readonly issues: string[] = [],
  ) {
    super(message);
    this.name = 'TemplateFormatError';
  }
}

/** Safe YAML parsing: core schema, no custom tags, unique keys, few aliases (no alias bombs). */
export function parseYamlDocument(text: string, what: string, maxBytes: number): unknown {
  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new TemplateFormatError(`${what} is larger than ${maxBytes} bytes`);
  }

  try {
    return parseYaml(text, { schema: 'core', uniqueKeys: true, maxAliasCount: 50, merge: true, strict: true });
  } catch (error) {
    throw new TemplateFormatError(`${what} is not valid YAML: ${(error as Error).message.split('\n')[0]}`);
  }
}

function parseWith<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const result = schema.safeParse(value);

  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.length ? `${issue.path.join('.')}: ` : ''}${issue.message}`,
    );

    throw new TemplateFormatError(`${what} is invalid: ${issues.slice(0, 5).join('; ')}`, issues);
  }

  return result.data;
}

export function parseRepositoryFile(text: string): RepositoryFile {
  return parseWith(repositoryFileSchema, parseYamlDocument(text, 'repository.yaml', 64 * 1024), 'repository.yaml');
}

export function parseAppFile(text: string): AppFile {
  return parseWith(appFileSchema, parseYamlDocument(text, 'app.yaml', 64 * 1024), 'app.yaml');
}

export function parseManifest(text: string): TemplateManifest {
  return parseWith(
    manifestSchema,
    parseYamlDocument(text, 'manifest.yaml', APP_STORE_LIMITS.manifestBytes),
    'manifest.yaml',
  );
}

export function parseIndex(text: string): RepositoryIndex {
  return parseWith(indexSchema, parseYamlDocument(text, 'index.yaml', APP_STORE_LIMITS.indexBytes), 'index.yaml');
}
