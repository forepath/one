import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { getMetadataStorage } from 'class-validator';

import type { JsonSchema, McpHttpBinding, McpParameter, McpRoute } from './mcp-catalog.types';

type ClassType = abstract new (...args: never[]) => object;

const PRIMITIVES = new Set<unknown>([String, Number, Boolean, Array, Object, Promise, undefined]);

/**
 * Request description of a route without a spec entry (routes of external plugins): parameters from the handler's
 * decorators, fields from the validation rules of its DTO classes.
 */
export function deriveHttpBinding(route: McpRoute): McpHttpBinding {
  const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, route.controller, route.handler) ?? {}) as Record<
    string,
    { index: number; data?: unknown }
  >;
  const types = (Reflect.getMetadata('design:paramtypes', route.controller.prototype, route.handler) ??
    []) as unknown[];
  const parameters: McpParameter[] = [...route.path.matchAll(/\{([^}]+)\}/g)].map((match) => ({
    name: match[1],
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
  const bodyProperties: Record<string, unknown> = {};
  let bodySchema: JsonSchema | undefined;

  for (const [key, arg] of Object.entries(args)) {
    const kind = Number(key.split(':')[0]);
    const type = types[arg.index];
    const name = typeof arg.data === 'string' ? arg.data : undefined;

    if (kind === RouteParamtypes.QUERY) {
      if (name) {
        parameters.push({ name, in: 'query', required: false, schema: primitiveSchema(type) });
      } else {
        const schema = classSchema(type);
        const required = new Set((schema?.['required'] as string[] | undefined) ?? []);

        for (const [property, propertySchema] of Object.entries((schema?.['properties'] ?? {}) as object)) {
          parameters.push({
            name: property,
            in: 'query',
            required: required.has(property),
            schema: propertySchema as JsonSchema,
          });
        }
      }
    } else if (kind === RouteParamtypes.BODY) {
      if (name) {
        bodyProperties[name] = primitiveSchema(type);
      } else {
        bodySchema = classSchema(type) ?? { type: 'object' };
      }
    }
  }

  if (Object.keys(bodyProperties).length > 0) {
    bodySchema = { type: 'object', properties: bodyProperties };
  }

  return {
    method: route.method,
    path: route.path,
    parameters,
    responseContentTypes: [],
    ...(bodySchema
      ? { body: { contentType: 'application/json', required: false, schema: bodySchema, fileFields: [] } }
      : {}),
  };
}

function primitiveSchema(type: unknown): JsonSchema {
  if (type === Number) {
    return { type: 'number' };
  }

  if (type === Boolean) {
    return { type: 'boolean' };
  }

  return type === Array ? { type: 'array' } : { type: 'string' };
}

function classSchema(type: unknown): JsonSchema | undefined {
  if (typeof type !== 'function' || PRIMITIVES.has(type)) {
    return undefined;
  }

  const metadata = getMetadataStorage().getTargetValidationMetadatas(type as never, '', false, false);
  const properties: Record<string, JsonSchema> = {};
  const optional = new Set<string>();

  for (const rule of metadata) {
    const property = (properties[rule.propertyName] ??= {});

    if (rule.type === 'conditionalValidation') {
      optional.add(rule.propertyName);
      continue;
    }

    const target = rule.each ? ((property['items'] ??= {}) as JsonSchema) : property;

    if (rule.each) {
      property['type'] = 'array';
    }

    applyRule(target, rule.name ?? rule.type, rule.constraints ?? []);
  }

  for (const [name, schema] of Object.entries(properties)) {
    if (!schema['type'] && !schema['enum']) {
      const design = Reflect.getMetadata('design:type', (type as ClassType).prototype, name) as unknown;

      Object.assign(
        schema,
        PRIMITIVES.has(design) ? (design === Object ? {} : primitiveSchema(design)) : { type: 'object' },
      );
    }
  }

  return {
    type: 'object',
    properties,
    required: Object.keys(properties).filter((name) => !optional.has(name)),
  };
}

function applyRule(schema: JsonSchema, rule: string, constraints: unknown[]): void {
  switch (rule) {
    case 'isString':
      schema['type'] = 'string';
      break;
    case 'isBoolean':
      schema['type'] = 'boolean';
      break;
    case 'isInt':
      schema['type'] = 'integer';
      break;
    case 'isNumber':
      schema['type'] = 'number';
      break;
    case 'isArray':
      schema['type'] = 'array';
      break;
    case 'isObject':
      schema['type'] = 'object';
      break;
    case 'isUuid':
      Object.assign(schema, { type: 'string', format: 'uuid' });
      break;
    case 'isEmail':
      Object.assign(schema, { type: 'string', format: 'email' });
      break;
    case 'isUrl':
      Object.assign(schema, { type: 'string', format: 'uri' });
      break;
    case 'isDateString':
    case 'isIso8601':
      Object.assign(schema, { type: 'string', format: 'date-time' });
      break;
    case 'isEnum':
      schema['enum'] = Array.isArray(constraints[1]) ? constraints[1] : Object.values((constraints[0] ?? {}) as object);
      break;
    case 'isIn':
      schema['enum'] = constraints[0];
      break;
    case 'min':
      schema['minimum'] = constraints[0];
      break;
    case 'max':
      schema['maximum'] = constraints[0];
      break;
    case 'minLength':
      schema['minLength'] = constraints[0];
      break;
    case 'maxLength':
      schema['maxLength'] = constraints[0];
      break;
    default:
      break;
  }
}
