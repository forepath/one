import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DiscoveryService, HttpAdapterHost } from '@nestjs/core';
import { parse } from 'yaml';

import { buildCatalog } from '../catalog/build-catalog';
import type { McpOperation, McpRoute } from '../catalog/mcp-catalog.types';
import { discoverPatRoutes } from '../catalog/route-discovery';
import { MCP_MODULE_OPTIONS } from '../constants/mcp.constants';
import type { McpModuleOptions } from '../mcp-module.options';
import { getRegisteredMcpOpenApiDocuments } from '../mcp-openapi.registry';

import { getMcpUnavailableReason } from './mcp-policy.service';

/** Marks controllers whose routes never become operations (the MCP endpoint itself). */
export const MCP_EXCLUDED_CONTROLLER = Symbol('MCP_EXCLUDED_CONTROLLER');

/** The operations of this process, built once from the registered routes and the shipped API specs. */
@Injectable()
export class McpCatalogService implements OnApplicationBootstrap {
  private readonly logger = new Logger(McpCatalogService.name);
  private catalog?: Map<string, McpOperation>;

  constructor(
    private readonly discovery: DiscoveryService,
    @Inject(MCP_MODULE_OPTIONS) private readonly options: McpModuleOptions,
    private readonly adapterHost: HttpAdapterHost,
  ) {}

  /**
   * Reading the API specs keeps the process busy for seconds: do it before the server accepts requests, not during the
   * first call. Processes without HTTP server (queue workers) never need the catalog.
   */
  onApplicationBootstrap(): void {
    if (this.adapterHost.httpAdapter && !getMcpUnavailableReason()) {
      this.load();
    }
  }

  /** Every operation, in the order of the areas. */
  list(): McpOperation[] {
    return [...this.load().values()];
  }

  get(id: string): McpOperation | undefined {
    return this.load().get(id);
  }

  private load(): Map<string, McpOperation> {
    if (this.catalog) {
      return this.catalog;
    }

    const controllers = this.discovery
      .getControllers()
      .map((wrapper) => wrapper.metatype as McpRoute['controller'] | null)
      .filter((type): type is McpRoute['controller'] => !!type && !Reflect.hasMetadata(MCP_EXCLUDED_CONTROLLER, type));
    const operations = buildCatalog({
      routes: discoverPatRoutes(controllers),
      openApiDocuments: [this.parseSpec('OpenAPI', this.options.loadOpenApi), ...getRegisteredMcpOpenApiDocuments()],
      asyncApiDocument: this.parseSpec('AsyncAPI', this.options.loadAsyncApi),
      sockets: this.options.sockets,
    });

    this.catalog = new Map(
      [...operations].sort(([, a], [, b]) => a.area.localeCompare(b.area) || a.id.localeCompare(b.id)),
    );
    this.logger.log(`MCP catalog ready (${this.catalog.size} operations)`);

    return this.catalog;
  }

  /** Without its spec an operation still works, described from the code only. */
  private parseSpec(name: string, load: () => string): unknown {
    try {
      return parse(load(), { maxAliasCount: 0 }) as unknown;
    } catch (error) {
      this.logger.error(`Could not read the ${name} document: ${(error as Error).message}`);

      return undefined;
    }
  }
}
