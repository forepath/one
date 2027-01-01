import { request } from 'node:http';
import { type AddressInfo } from 'node:net';

import {
  getInternalMcpBlockedAreas,
  getInternalMcpUserId,
  markExchangedPat,
  McpActivityEntity,
  McpSettingsEntity,
  PatScopesGuard,
  RequireInteractiveSession,
  RequireScopes,
  UserEntity,
  UserPersonalAccessTokenEntity,
  UserRole,
  UsersRoles,
  UsersRolesGuard,
} from '@forepath/identity/backend';
import {
  Body,
  type CanActivate,
  Controller,
  Delete,
  type ExecutionContext,
  Get,
  Header,
  type INestApplication,
  Injectable,
  Module,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { IsInt, IsOptional, IsString } from 'class-validator';
import type { Request } from 'express';
import type { Server } from 'socket.io';

import { MCP_MODULE_OPTIONS } from './constants/mcp.constants';
import { McpController } from './controllers/mcp.controller';
import { McpHttpDispatcher } from './dispatch/http-dispatcher.service';
import { McpInternalConnectionService } from './dispatch/internal-connection.service';
import { McpSocketDispatcher } from './dispatch/socket-dispatcher.service';
import type { McpModuleOptions } from './mcp-module.options';
import { createMcpBodyMiddleware } from './middleware/mcp-body.middleware';
import { McpActivityService } from './services/mcp-activity.service';
import { McpCatalogService } from './services/mcp-catalog.service';
import { McpLimitsService } from './services/mcp-limits.service';
import { McpPolicyService } from './services/mcp-policy.service';
import { McpServerService } from './services/mcp-server.service';
import { McpToolsService } from './services/mcp-tools.service';

class CreateNoteDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsInt()
  priority?: number;
}

/** Ends the slow operations that are running. */
const running: Array<() => void> = [];
const seen: Array<{ ip?: string; caller?: string; tenant?: unknown }> = [];
/** Switched off areas the API was told about. */
const blocked: Array<readonly string[]> = [];

@Controller('notes')
class NotesController {
  @Get()
  @RequireScopes('notes:read')
  list(@Req() req: Request, @Query('search') search?: string) {
    blocked.push(getInternalMcpBlockedAreas(req));
    seen.push({ ip: req.ip, caller: getInternalMcpUserId(req), tenant: req.headers['x-tenant'] });

    return [{ id: 1, title: search ?? 'first' }];
  }

  @Get('big')
  @RequireScopes('notes:read')
  big() {
    return 'x'.repeat(300_000);
  }

  @Get(':id/file')
  @RequireScopes('notes:read')
  @Header('Content-Type', 'application/pdf')
  file(@Param('id') id: string) {
    return new StreamableFile(Buffer.from(`file ${id}`));
  }

  @Post()
  @RequireScopes('notes:write')
  create(@Body() dto: CreateNoteDto) {
    return { id: 2, ...dto };
  }

  @Post('search')
  @RequireScopes('notes:read')
  search(@Body() _body: { purge?: boolean; folders?: object[] }) {
    return [];
  }

  @Delete(':id')
  @RequireScopes('notes:write')
  remove(@Param('id') id: string) {
    return { removed: id };
  }

  @Get('live')
  @RequireScopes('notes:read')
  live() {
    return 'live';
  }

  @Get('admin')
  @RequireScopes('notes:admin')
  @UsersRoles(UserRole.ADMIN)
  admin() {
    return 'admin';
  }

  @Get('interactive')
  @RequireInteractiveSession()
  interactive() {
    return 'never';
  }

  @Post('slow')
  @RequireScopes('notes:write')
  async slow() {
    await new Promise<void>((resolve) => running.push(resolve));

    return { done: true };
  }

  @Get(':id')
  @RequireScopes('notes:read')
  one(@Param('id') id: string) {
    return { id };
  }
}

@WebSocketGateway({ namespace: 'socket/notes' })
class NotesGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('joinNotes')
  join(@MessageBody() body: { notebook: string }) {
    setTimeout(() => this.server.emit('noteChanged', { notebook: body.notebook }), 20);

    return { event: 'joined', data: {} };
  }

  @SubscribeMessage('archive')
  archive(@MessageBody() body: { note?: string }) {
    return body.note
      ? { event: 'archived', data: { note: body.note } }
      : { event: 'error', data: { message: 'note is required' } };
  }
}

let user: Record<string, unknown>;

/** Stands in for the token guards: the caller is whoever the test says. */
@Injectable()
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getRequest<{ user: unknown }>().user = user;

    return true;
  }
}

const OPEN_API = `
paths:
  /notes:
    get: { operationId: listNotes, summary: List notes, parameters: [{ name: search, in: query, schema: { type: string } }] }
  /notes/search:
    post:
      operationId: searchNotes
      summary: Search notes
      x-mcp-access: read
      x-mcp-delete-when: [purge, folders.empty]
      requestBody: { content: { application/json: { schema: { type: object, properties: { purge: { type: boolean }, folders: { type: array, items: { type: object } } } } } } }
  /notes/live:
    get: { operationId: watchNotes, summary: Watch notes, x-mcp-access: none }
  /notes/{noteId}:
    get:
      operationId: getNote
      summary: Get a note
      parameters: [{ name: noteId, in: path, required: true, schema: { type: string } }]
  /notes/{noteId}/file:
    get:
      operationId: downloadNote
      summary: Download a note
      parameters: [{ name: noteId, in: path, required: true, schema: { type: string } }]
`;
const JOIN = { event: 'joinNotes', parameters: { notebook: 'Notebook.' }, confirmedBy: 'joined' };
const OPTIONS: McpModuleOptions = {
  serverName: 'test',
  productName: 'Test',
  productDescription: 'A test product.',
  workflows: ['List notes.'],
  tenantPath: false,
  loadOpenApi: () => OPEN_API,
  loadAsyncApi: () => '{}',
  sockets: [
    {
      name: 'notes',
      namespace: () => 'socket/notes',
      inbound: { joinNotes: ['notes:read'], archive: ['notes:write'] },
      outbound: { noteChanged: ['notes:read'], joined: [], archived: [] },
      defaultJoins: [JOIN],
      internalEvents: ['joined', 'archived'],
      actions: [{ event: 'archive', access: 'delete', summary: 'Archive a note', repliedBy: 'archived' }],
    },
  ],
};
let settings: Partial<McpSettingsEntity> | null = null;
const activity: Array<Record<string, unknown>> = [];

@Module({
  imports: [DiscoveryModule],
  controllers: [NotesController, McpController],
  providers: [
    NotesGateway,
    { provide: APP_GUARD, useClass: FakeAuthGuard },
    { provide: APP_GUARD, useClass: UsersRolesGuard },
    { provide: APP_GUARD, useClass: PatScopesGuard },
    { provide: MCP_MODULE_OPTIONS, useValue: OPTIONS },
    { provide: getRepositoryToken(McpSettingsEntity), useValue: { findOne: async () => settings } },
    {
      provide: getRepositoryToken(McpActivityEntity),
      useValue: { insert: async (row: Record<string, unknown>) => activity.push(row), delete: async () => undefined },
    },
    { provide: getRepositoryToken(UserEntity), useValue: {} },
    { provide: getRepositoryToken(UserPersonalAccessTokenEntity), useValue: {} },
    McpCatalogService,
    McpPolicyService,
    McpActivityService,
    McpLimitsService,
    McpInternalConnectionService,
    McpHttpDispatcher,
    McpSocketDispatcher,
    McpToolsService,
    McpServerService,
  ],
})
class TestAppModule {}

const POLICY = {
  enabled: true,
  allowRead: true,
  allowWrite: true,
  allowDelete: true,
  disabledAreas: [],
  disabledOperations: [],
};

describe('MCP server', () => {
  const authenticationMethod = process.env['AUTHENTICATION_METHOD'];
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    process.env['AUTHENTICATION_METHOD'] = 'users';
    const module = await Test.createTestingModule({ imports: [TestAppModule] }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(createMcpBodyMiddleware());
    app.use((req: Request, _res: unknown, next: () => void) => {
      if (req.headers.authorization === 'Bearer session') {
        markExchangedPat(req, 'user-1');
      }

      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    app.useWebSocketAdapter(new IoAdapter(app));
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/mcp`;
  });

  afterAll(async () => {
    await app.close();

    if (authenticationMethod === undefined) {
      delete process.env['AUTHENTICATION_METHOD'];
    } else {
      process.env['AUTHENTICATION_METHOD'] = authenticationMethod;
    }
  });

  beforeEach(() => {
    settings = null;
    activity.length = 0;
    seen.length = 0;
    user = {
      id: 'user-1',
      roles: ['user'],
      amr: ['pat'],
      patId: 'token-1',
      scopes: ['mcp:write', 'notes:write', 'websocket:notes:read'],
    };
  });

  async function post(body: unknown, target = url) {
    return await fetch(target, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: 'Bearer session',
      },
      body: JSON.stringify(body),
    });
  }

  async function rpc(method: string, params: unknown) {
    const response = await post({ jsonrpc: '2.0', id: 1, method, params });
    const text = await response.text();
    const payload = /^data: (.*)$/m.exec(text)?.[1] ?? text;

    expect(response.status).toBe(200);

    return (JSON.parse(payload) as { result: Record<string, never> }).result;
  }

  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = (await rpc('tools/call', { name, arguments: args })) as unknown as {
      isError?: boolean;
      content: Array<{ type: string; text?: string; resource?: { blob: string; mimeType: string } }>;
    };
    const text = result.content[0].text ?? '';

    return { isError: result.isError === true, text, content: result.content, data: safeParse(text) };
  }

  function safeParse(text: string): Record<string, never> {
    try {
      return JSON.parse(text) as Record<string, never>;
    } catch {
      return {};
    }
  }

  it('introduces itself with instructions', async () => {
    const result = await rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });

    expect(result['serverInfo']).toMatchObject({ name: 'test' });
    expect(result['instructions']).toContain('search_operations');
  });

  it('lists the tools the token can use', async () => {
    const names = async () =>
      ((await rpc('tools/list', {}))['tools'] as Array<{ name: string }>).map((tool) => tool.name);

    await expect(names()).resolves.toEqual([
      'guide',
      'search_operations',
      'describe_operation',
      'run_read_operation',
      'run_write_operation',
      'run_delete_operation',
      'wait_for_events',
    ]);

    user = { ...user, scopes: ['mcp:write', 'notes:read'] };
    await expect(names()).resolves.toEqual(['guide', 'search_operations', 'describe_operation', 'run_read_operation']);
  });

  it('explains the caller and the areas', async () => {
    const { data } = await call('guide');

    expect(data['you']).toMatchObject({ role: 'user', tokenScopes: user['scopes'] });
    expect(data['areas']).toEqual({ notes: { read: 5, write: 2, delete: 2, events: 1 } });
  });

  it('finds only operations the token may use, never the endpoint itself or interactive routes', async () => {
    const { data } = await call('search_operations', {});
    const ids = (data['operations'] as Array<{ operation: string }>).map((item) => item.operation);

    expect(ids.sort()).toEqual([
      'archive',
      'downloadNote',
      'getNote',
      'listNotes',
      'notes/noteChanged',
      'notes_big',
      'notes_create',
      'notes_remove',
      'notes_slow',
      'searchNotes',
    ]);
  });

  it('describes operations from the spec, or from the code without a spec entry', async () => {
    expect((await call('describe_operation', { operation: 'listNotes' })).data).toMatchObject({
      request: 'GET /notes',
      runWith: 'run_read_operation',
      query: [{ name: 'search', required: false }],
    });
    expect((await call('describe_operation', { operation: 'notes_create' })).data['body']).toMatchObject({
      schema: {
        properties: { title: { type: 'string' }, priority: { type: 'integer' } },
        required: ['title'],
      },
    });
  });

  it('runs a read through the real API with the address, user and tenant of the caller', async () => {
    const result = await call('run_read_operation', { operation: 'listNotes', query: { search: 'a&b' } });

    expect(result.data).toEqual({ status: 200, result: [{ id: 1, title: 'a&b' }] });
    expect(seen).toEqual([{ ip: '127.0.0.1', caller: 'user-1', tenant: 'default' }]);
    expect(activity).toEqual([
      expect.objectContaining({
        userId: 'user-1',
        tokenId: 'token-1',
        operation: 'listNotes',
        access: 'read',
        outcome: 'success',
        statusCode: 200,
      }),
    ]);
  });

  it('passes validation errors of the API on', async () => {
    const result = await call('run_write_operation', { operation: 'notes_create', body: { title: 1, other: true } });

    expect(result.isError).toBe(true);
    expect(result.data['status']).toBe(400);
    expect(result.text).toContain('property other should not exist');
    expect(activity[0]).toMatchObject({ outcome: 'failed', statusCode: 400 });
  });

  it('keeps read, write and delete apart', async () => {
    const result = await call('run_read_operation', { operation: 'notes_remove', pathParameters: { id: '1' } });

    expect(result.isError).toBe(true);
    expect(result.text).toContain('run_delete_operation');
    expect(
      (await call('run_delete_operation', { operation: 'notes_remove', pathParameters: { id: '1' } })).data,
    ).toEqual({
      status: 200,
      result: { removed: '1' },
    });
  });

  it.each(['..', '.', '', '../../auth/tokens'])('never leaves the route with the path value "%s"', async (id) => {
    const result = await call('run_delete_operation', { operation: 'notes_remove', pathParameters: { id } });

    if (id.includes('/')) {
      expect(result.data).toEqual({ status: 200, result: { removed: id } });
    } else {
      expect(result.isError).toBe(true);
      expect(activity[0]).toMatchObject({ outcome: 'failed', statusCode: null });
    }
  });

  it('rejects unknown parameters and headers', async () => {
    expect((await call('run_read_operation', { operation: 'listNotes', query: { evil: 1 } })).text).toContain('evil');
    expect(
      (await call('run_read_operation', { operation: 'listNotes', headers: { authorization: 'x' } })).text,
    ).toContain('Unknown header');
    expect(seen).toEqual([]);
  });

  it('rejects misspelled tool inputs instead of ignoring them', async () => {
    const result = await call('run_read_operation', { operation: 'listNotes', parameters: { search: 'x' } });

    expect(result).toMatchObject({
      isError: true,
      text: expect.stringContaining('Unknown input: parameters. Allowed: operation'),
    });
    expect((await call('guide', { area: 'notes' })).text).toContain('takes no input');
  });

  it('returns files as encoded content and cuts long text', async () => {
    const file = await call('run_read_operation', { operation: 'downloadNote', pathParameters: { noteId: '7' } });

    expect(file.content[1].resource).toMatchObject({
      mimeType: 'application/pdf',
      blob: Buffer.from('file 7').toString('base64'),
    });

    const big = await call('run_read_operation', { operation: 'notes_big' });

    expect(big.text.length).toBeLessThan(201_000);
    expect(big.text).toContain('Cut off');
  });

  it('refuses operations without scope or role and records it', async () => {
    user = { ...user, scopes: ['mcp:write', 'notes:read'] };
    expect((await call('run_write_operation', { operation: 'notes_create' })).text).toContain('notes:write');

    user = { ...user, scopes: ['mcp:write', 'notes:admin'] };
    expect((await call('run_read_operation', { operation: 'notes_admin' })).text).toContain(
      'not available for your role',
    );
    expect(activity.map((row) => row['outcome'])).toEqual(['denied', 'denied']);
  });

  it('follows the settings of the administrators', async () => {
    settings = { ...POLICY, allowDelete: false, disabledOperations: ['notes_create'] };

    expect((await call('run_delete_operation', { operation: 'notes_remove' })).text).toContain('switched off');
    expect((await call('run_write_operation', { operation: 'notes_create' })).text).toContain('switched off');
    expect((await call('search_operations', { query: 'create' })).text).not.toContain('notes_create');

    settings = { ...POLICY, disabledAreas: ['notes'] };
    expect((await call('search_operations')).data['total']).toBe(0);

    settings = { ...POLICY, enabled: false };
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(403);
  });

  it('tells the API which areas are switched off, for routes that cover several', async () => {
    settings = { ...POLICY, disabledAreas: ['invoices'] };
    await call('run_read_operation', { operation: 'listNotes' });

    expect(blocked.at(-1)).toEqual(['invoices']);
  });

  it.each([
    ['console sessions', { amr: ['pwd'], patId: undefined }],
    ['app tokens', { amr: ['pat', 'app'] }],
    ['tokens without the MCP scope', { scopes: ['notes:write'] }],
  ])('refuses %s', async (_name, overrides) => {
    user = { ...user, ...overrides };
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status).toBe(403);
  });

  it('has no tenant path for products without tenants and no other methods', async () => {
    expect((await post({}, `${url}/default`)).status).toBe(404);
    expect((await fetch(url, { headers: { authorization: 'Bearer session' } })).status).toBe(405);
  });

  it('runs socket actions and reports their errors', async () => {
    user = { ...user, scopes: ['mcp:write', 'notes:write', 'websocket:notes:read'] };
    expect((await call('run_delete_operation', { operation: 'archive', body: { note: '1' } })).data).toEqual({
      result: { note: '1' },
    });

    const failed = await call('run_delete_operation', { operation: 'archive', body: {} });

    expect(failed).toMatchObject({ isError: true, text: 'note is required' });
  });

  it('waits for live events', async () => {
    const result = await call('wait_for_events', {
      events: ['notes/noteChanged'],
      parameters: { notebook: 'n1' },
      maxEvents: 1,
      timeoutSeconds: 5,
    });

    expect(result.data).toMatchObject({
      timedOut: false,
      events: [{ event: 'noteChanged', payload: { notebook: 'n1' } }],
    });
    expect((await call('wait_for_events', { events: ['notes/noteChanged'] })).text).toContain('"notebook" is required');
  });

  it('caps and lists every event type of a wait', async () => {
    const events = Array.from({ length: 11 }, (_, index) => `notes/event${index}`);

    expect((await call('wait_for_events', { events })).text).toContain('at most 10');
    expect(activity).toEqual([]);

    await call('wait_for_events', {
      events: ['notes/noteChanged'],
      parameters: { notebook: 'n1' },
      maxEvents: 1,
      timeoutSeconds: 5,
    });
    expect(activity).toHaveLength(1);
  });

  it('explains text that cannot be sent', async () => {
    const result = await call('run_read_operation', { operation: 'getNote', pathParameters: { noteId: '\ud800' } });

    expect(result).toMatchObject({ isError: true, text: expect.stringContaining('missing or invalid') });
  });

  it('refuses long searches', async () => {
    const result = await call('search_operations', { query: 'a '.repeat(200) });

    expect(result).toMatchObject({ isError: true, text: expect.stringContaining('at most 200 characters') });
  });

  it('refuses a path value that reaches another operation', async () => {
    const run = { operation: 'getNote', pathParameters: { noteId: 'BIG' } };

    expect((await call('run_read_operation', run)).text).toContain('addresses another operation');
    expect((await call('run_read_operation', { ...run, pathParameters: { noteId: '7' } })).data).toMatchObject({
      result: { id: '7' },
    });
  });

  it('treats a write as delete when the body switches on an irreversible option', async () => {
    const purge = { operation: 'searchNotes', body: '{"purge":true}' };

    expect((await call('run_read_operation', purge)).text).toContain('with "purge" has access type "delete"');
    expect((await call('run_delete_operation', purge)).isError).toBe(false);
    expect((await call('run_read_operation', { ...purge, body: { purge: false } })).isError).toBe(false);

    expect((await call('run_read_operation', { ...purge, body: { purge: [] } })).text).not.toContain('access type');

    expect(activity[0]).toMatchObject({ operation: 'searchNotes', access: 'delete' });

    // Also in an entry of a list.
    const folders = (...list: object[]) => ({ ...purge, body: { folders: list } });

    expect((await call('run_read_operation', folders({ id: 1 }, { empty: true }))).text).toContain(
      'with "folders.empty" has access type "delete"',
    );
    expect((await call('run_delete_operation', folders({ empty: true }))).isError).toBe(false);
    expect((await call('run_read_operation', folders({ id: 1 }, { empty: false }))).isError).toBe(false);

    settings = { ...POLICY, allowDelete: false };
    activity.length = 0;
    expect((await call('run_delete_operation', purge)).text).toContain('switched off');
    expect(activity).toEqual([expect.objectContaining({ outcome: 'denied', access: 'delete' })]);
  });

  it('refuses batches', async () => {
    const message = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} };

    expect((await post([message, message])).status).toBe(400);
  });

  it('refuses session tokens issued for a personal access token', async () => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer jwt' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('personal access token itself');
  });

  it('counts operations until they have finished, not until the client disconnects', async () => {
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 100 && !done(); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      expect(done()).toBe(true);
    };
    const client = new AbortController();
    const message = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'run_write_operation', arguments: { operation: 'notes_slow' } },
    };
    const calls = Array.from({ length: 5 }, () =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: 'Bearer session',
        },
        body: JSON.stringify(message),
        signal: client.signal,
      })
        .then((response) => response.text())
        .catch(() => 'disconnected'),
    );

    await until(() => running.length === 5);
    client.abort();
    expect(await Promise.all(calls)).toEqual(Array(5).fill('disconnected'));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect((await call('run_read_operation', { operation: 'listNotes' })).text).toContain('already run 5');
    activity.length = 0;

    running.splice(0).forEach((finish) => finish());
    await until(() => activity.length === 5);

    expect(activity.every((entry) => entry['outcome'] === 'success' && entry['statusCode'] === 201)).toBe(true);
    expect((await call('run_read_operation', { operation: 'listNotes' })).isError).toBe(false);
  });

  it('limits unfinished request bodies per user', async () => {
    const { hostname, port, pathname } = new URL(url);
    const open = Array.from({ length: 10 }, () => {
      const pending = request({
        hostname,
        port,
        path: pathname,
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer session' },
      });

      pending.on('error', () => undefined);
      pending.write('{');

      return pending;
    });

    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(429);
    } finally {
      open.forEach((pending) => pending.destroy());
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect((await post({ jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(200);
  });

  it('refuses requests above the size limit', async () => {
    const response = await post({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: { x: 'x'.repeat(11_000_000) },
    }).catch(() => undefined);

    expect(response?.status ?? 413).toBe(413);
  });
});
