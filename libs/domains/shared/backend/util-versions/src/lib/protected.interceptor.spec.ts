import { Body, Controller, Delete, Get, NotFoundException, Param, Patch, Req } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Request } from 'express';
import { Column, DataSource, Entity, PrimaryColumn, QueryFailedError } from 'typeorm';

import { version } from './version';
import { Protected, ProtectedValue } from './versions.decorators';
import { VersionsModule } from './versions.module';

@Entity()
class Note {
  @PrimaryColumn()
  id!: string;

  @Column({ type: 'varchar' })
  text!: string;
}

const NOTE_VERSION = version(Note, ['text']);
const notes = new Map<string, Note>();
const titles = new Map<string, string>();

@Controller('notes')
class NotesController {
  @Get(':id')
  get(@Param('id') id: string, @Req() request: Request) {
    const note = notes.get(id);

    if (!note || request.header('x-user') === 'stranger') throw new NotFoundException();

    return { ...note, version: NOTE_VERSION.of(note) };
  }

  @Patch(':id')
  @Protected(NOTE_VERSION, {
    current: (notes: NotesController, request) => notes.get(request.params['id'] as string, request),
  })
  update(@Param('id') id: string, @Body() { text }: { text: string }, @Req() request: Request) {
    this.get(id, request);
    notes.set(id, { id, text });

    return this.get(id, request);
  }

  @Delete('of/:note')
  @Protected(NOTE_VERSION, { id: ({ params }) => params['note'] as string, current: () => 'current' })
  remove(@Param('note') id: string) {
    notes.delete(id);
  }

  @Patch('titles/:name')
  @ProtectedValue<NotesController>({
    key: (_controller, { params }) => `title:${params['name'] as string}`,
    version: async (_controller, { params }) => titles.get(params['name'] as string) ?? '0',
    current: (_controller, { params }) => ({ text: titles.get(params['name'] as string) }),
  })
  setTitle(@Param('name') name: string, @Body() { text }: { text: string }) {
    titles.set(name, text);

    return { text };
  }
}

describe('Protected', () => {
  let app: INestApplication;
  let url: string;
  const findOne = jest.fn(async ({ where }: { where: { id: string } }) => notes.get(where.id) ?? null);
  const send = async (method: string, path: string, headers: Record<string, string> = {}, text = 'new') => {
    const response = await fetch(`${url}/notes/${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      ...(method === 'PATCH' ? { body: JSON.stringify({ text }) } : {}),
    });
    const body = await response.text();

    return { status: response.status, body: body ? JSON.parse(body) : undefined };
  };

  beforeAll(async () => {
    const connection = { connect: jest.fn(), query: async () => [{ isDone: true }], release: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      imports: [
        {
          module: class DataModule {},
          global: true,
          providers: [
            {
              provide: DataSource,
              useValue: { createQueryRunner: () => connection, getRepository: () => ({ findOne }) },
            },
          ],
          exports: [DataSource],
        },
        VersionsModule,
      ],
      controllers: [NotesController],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    findOne.mockClear();
    notes.clear();
    notes.set('1', { id: '1', text: 'old' });
  });

  it('saves if nobody else has changed the entry, and returns the version for the next change', async () => {
    const { body } = await send('GET', '1');
    const first = await send('PATCH', '1', { 'x-entry-version': body.version }, 'second');
    const second = await send('PATCH', '1', { 'x-entry-version': first.body.version }, 'third');

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(notes.get('1')?.text).toBe('third');
  });

  it('saves nothing otherwise, and returns the entry as it is now', async () => {
    const { body } = await send('GET', '1');

    notes.set('1', { id: '1', text: 'from somebody else' });

    const answer = await send('PATCH', '1', { 'x-entry-version': body.version });

    expect(answer).toMatchObject({
      status: 409,
      body: { code: 'ENTRY_CHANGED', current: { text: 'from somebody else', version: expect.any(String) } },
    });
    expect(notes.get('1')?.text).toBe('from somebody else');
  });

  it('gives the usual answer to somebody who may not see the entry', async () => {
    const answer = await send('PATCH', '1', { 'x-entry-version': 'guessed', 'x-user': 'stranger' });

    expect(answer.status).toBe(404);
    expect(JSON.stringify(answer.body)).not.toContain('old');
  });

  it('leaves an entry that does not exist to the route, also with an id that the database refuses', async () => {
    findOne.mockRejectedValueOnce(
      new QueryFailedError('', [], Object.assign(new Error('invalid uuid'), { code: '22P02' })),
    );

    expect((await send('PATCH', '2', { 'x-entry-version': 'v' })).status).toBe(404);
    expect((await send('PATCH', 'x', { 'x-entry-version': 'v' })).status).toBe(404);
  });

  it('compares nothing without a version, so that existing integrations keep working', async () => {
    notes.set('1', { id: '1', text: 'from somebody else' });

    expect((await send('PATCH', '1')).status).toBe(200);
    expect(findOne).not.toHaveBeenCalled();
  });

  it('finds the id under another name', async () => {
    expect(await send('DELETE', 'of/1', { 'x-entry-version': 'old' })).toMatchObject({
      status: 409,
      body: { current: 'current' },
    });
    expect((await send('DELETE', 'of/1', { 'x-entry-version': NOTE_VERSION.of(notes.get('1') as Note) })).status).toBe(
      200,
    );
    expect(notes.size).toBe(0);
  });

  it('protects a value that has no entry of its own yet', async () => {
    titles.clear();

    expect((await send('PATCH', 'titles/main', { 'x-entry-version': '0' }, 'first')).status).toBe(200);
    expect(await send('PATCH', 'titles/main', { 'x-entry-version': '0' }, 'second')).toMatchObject({
      status: 409,
      body: { code: 'ENTRY_CHANGED', current: { text: 'first' } },
    });
    expect(titles.get('main')).toBe('first');
  });
});
