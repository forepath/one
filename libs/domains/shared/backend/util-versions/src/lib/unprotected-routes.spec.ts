import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Controller, Delete, Get, Patch, Post } from '@nestjs/common';
import { Column, Entity, PrimaryColumn } from 'typeorm';

import { compareUnprotectedRoutes, findUnprotectedRoutes } from './unprotected-routes';
import { version } from './version';
import { Protected, Unprotected } from './versions.decorators';

@Entity()
class Note {
  @PrimaryColumn()
  id!: string;

  @Column({ type: 'varchar' })
  text!: string;
}

@Controller('notes')
class NotesController {
  @Get(':id')
  get() {}

  @Post()
  create() {}

  @Patch(':id')
  @Protected(version(Note, ['text']), { current: () => null })
  update() {}

  @Post(':id/comments')
  @Unprotected('Only adds a comment')
  comment() {}

  @Post(':id/approve')
  approve() {}

  @Delete(':id')
  @Unprotected(' ')
  remove() {}
}

describe('routes without protection', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'versions-')), 'unprotected-routes.txt');

  it('finds changes and actions that are neither protected nor named with a reason', () => {
    expect(findUnprotectedRoutes([NotesController])).toEqual(['DELETE /notes/:id', 'POST /notes/:id/approve']);
  });

  it('reports new routes, and never adds them to the file', () => {
    writeFileSync(file, 'DELETE /notes/:id\nPATCH /notes/:id\n');

    expect(compareUnprotectedRoutes(file, [NotesController], {})).toEqual({
      added: ['POST /notes/:id/approve'],
      done: ['PATCH /notes/:id'],
    });
    expect(compareUnprotectedRoutes(file, [NotesController], { UPDATE_UNPROTECTED_ROUTES: 'true' })).toEqual({
      added: ['POST /notes/:id/approve'],
      done: [],
    });
    expect(readFileSync(file, 'utf8')).toBe('DELETE /notes/:id\n');
  });

  it('does not change the file in the pipeline', () => {
    writeFileSync(file, 'PATCH /notes/:id\n');
    compareUnprotectedRoutes(file, [NotesController], { UPDATE_UNPROTECTED_ROUTES: 'true', CI: 'true' });

    expect(readFileSync(file, 'utf8')).toBe('PATCH /notes/:id\n');
  });
});
