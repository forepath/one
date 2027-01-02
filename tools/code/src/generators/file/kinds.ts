import { toConstantCase, toPascalCase } from '../utils/structure-layout';

export interface FileNames {
  /** Name without ending, such as `offer-issue`. */
  name: string;
  /** Key of the area or contributor. */
  key: string;
  /** Exported class, such as `OfferIssueService`. */
  className: string;
  isConsole: boolean;
}

interface FileKind {
  folder: string;
  ending: string;
  part: 'backend' | 'console' | 'any';
  /** Property of the registration and what is entered there. */
  registration?: { property: string; single?: boolean; name?: (names: FileNames) => string };
  /** Content per ending. Files with other endings are listed too, such as the template of a component. */
  files: (names: FileNames) => Record<string, string>;
  /** `undefined` for files that contain nothing to test. */
  test?: (names: FileNames) => string;
  /** Further tests per ending, for kinds with several files. */
  moreTests?: (names: FileNames) => Record<string, string>;
}

const injectable = ({ className, isConsole }: FileNames, body = ''): string =>
  `import { Injectable } from '${isConsole ? '@angular/core' : '@nestjs/common'}';

/** TODO: one sentence that says what it is for. */
@Injectable(${isConsole ? "{ providedIn: 'root' }" : ''})
export class ${className} {${body}}
`;

const todoTest =
  (ending: string) =>
  ({ name, className }: FileNames): string => `import { ${className} } from './${name}${ending.replace(/\.ts$/, '')}';

describe('${className}', () => {
  it('can be created', () => {
    expect(new ${className}()).toBeInstanceOf(${className});
  });
});
`;

const componentFiles = ({ name, key, className }: FileNames): Record<string, string> => ({
  '.component.ts': `import { ChangeDetectionStrategy, Component } from '@angular/core';

/** TODO: one sentence that says what it shows. */
@Component({
  selector: '${key}-${name}',
  templateUrl: './${name}.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ${className} {}
`,
  '.component.html': `<section></section>\n`,
});

const componentTest = ({ name, className }: FileNames): string => `import { TestBed } from '@angular/core/testing';

import { ${className} } from './${name}.component';

describe('${className}', () => {
  it('shows its content', () => {
    const fixture = TestBed.createComponent(${className});

    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('section')).not.toBeNull();
  });
});
`;

const STATE_FILES = ({ name, key }: FileNames): Record<string, string> => {
  const type = toPascalCase(name);
  const constant = toConstantCase(name);
  const variable = type[0].toLowerCase() + type.slice(1);

  return {
    '.actions.ts': `import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const ${type}Actions = createActionGroup({
  source: '${key}/${name}',
  events: {
    load: emptyProps(),
    loadSuccess: props<{ items: readonly unknown[] }>(),
    loadFailure: props<{ error: string }>(),
  },
});
`,
    '.reducer.ts': `import { createFeature, createReducer, on } from '@ngrx/store';

import { ${type}Actions } from './${name}.actions';

export interface ${type}State {
  items: readonly unknown[];
  loading: boolean;
  error: string | null;
}

export const ${constant}_INITIAL_STATE: ${type}State = { items: [], loading: false, error: null };

export const ${variable}Feature = createFeature({
  name: '${key}/${name}',
  reducer: createReducer(
    ${constant}_INITIAL_STATE,
    on(${type}Actions.load, (state): ${type}State => ({ ...state, loading: true, error: null })),
    on(${type}Actions.loadSuccess, (state, { items }): ${type}State => ({ ...state, items, loading: false })),
    on(${type}Actions.loadFailure, (state, { error }): ${type}State => ({ ...state, error, loading: false })),
  ),
});
`,
    '.selectors.ts': `import { ${variable}Feature } from './${name}.reducer';

export const { selectItems: select${type}, selectLoading: select${type}Loading, selectError: select${type}Error } =
  ${variable}Feature;
`,
    '.effects.ts': `import { Injectable } from '@angular/core';

/** Calls the API and turns the answers into actions. */
@Injectable()
export class ${type}Effects {}
`,
    '.facade.ts': `import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import { ${type}Actions } from './${name}.actions';
import { select${type}, select${type}Error, select${type}Loading } from './${name}.selectors';

/** The only door to this state. */
@Injectable({ providedIn: 'root' })
export class ${type}Facade {
  private readonly store = inject(Store);

  readonly items = this.store.selectSignal(select${type});
  readonly loading = this.store.selectSignal(select${type}Loading);
  readonly error = this.store.selectSignal(select${type}Error);

  load(): void {
    this.store.dispatch(${type}Actions.load());
  }
}
`,
  };
};

const stateTest = ({ name }: FileNames): string => {
  const type = toPascalCase(name);
  const constant = toConstantCase(name);
  const variable = type[0].toLowerCase() + type.slice(1);

  return `import { ${type}Actions } from './${name}.actions';
import { ${constant}_INITIAL_STATE, ${variable}Feature } from './${name}.reducer';

const { reducer } = ${variable}Feature;

describe('${name} state', () => {
  it('loads the entries', () => {
    const loading = reducer(${constant}_INITIAL_STATE, ${type}Actions.load());

    expect(loading.loading).toBe(true);
    expect(reducer(loading, ${type}Actions.loadSuccess({ items: [1] }))).toEqual({
      items: [1],
      loading: false,
      error: null,
    });
  });

  it('keeps the error', () => {
    expect(reducer(${constant}_INITIAL_STATE, ${type}Actions.loadFailure({ error: 'x' })).error).toBe('x');
  });
});
`;
};

const moreStateTests = ({ name }: FileNames): Record<string, string> => {
  const type = toPascalCase(name);
  const variable = type[0].toLowerCase() + type.slice(1);

  return {
    '.effects.spec.ts': `import { TestBed } from '@angular/core/testing';

import { ${type}Effects } from './${name}.effects';

describe('${type}Effects', () => {
  it('can be created', () => {
    TestBed.configureTestingModule({ providers: [${type}Effects] });
    expect(TestBed.inject(${type}Effects)).toBeTruthy();
  });
});
`,
    '.selectors.spec.ts': `import { ${variable}Feature } from './${name}.reducer';
import { select${type}, select${type}Error, select${type}Loading } from './${name}.selectors';

describe('${name} selectors', () => {
  it('read the state', () => {
    const state = { [${variable}Feature.name]: { items: [1], loading: true, error: 'x' } };

    expect([select${type}(state), select${type}Loading(state), select${type}Error(state)]).toEqual([[1], true, 'x']);
  });
});
`,
    '.facade.spec.ts': `import { TestBed } from '@angular/core/testing';
import { provideState, provideStore } from '@ngrx/store';

import { ${type}Facade } from './${name}.facade';
import { ${variable}Feature } from './${name}.reducer';

describe('${type}Facade', () => {
  it('starts loading', () => {
    TestBed.configureTestingModule({ providers: [provideStore(), provideState(${variable}Feature)] });
    const facade = TestBed.inject(${type}Facade);

    facade.load();

    expect([facade.items(), facade.loading(), facade.error()]).toEqual([[], true, null]);
  });
});
`,
  };
};

const className = ({ className: name }: FileNames): string => name;
const single = (ending: string, content: (names: FileNames) => string) => (names: FileNames) => ({
  [ending]: content(names),
});

/** Every kind that the generator creates. Folders and endings have to be in `tools/structure/layout.json`. */
export const FILE_KINDS: Record<string, FileKind> = {
  'api-service': {
    folder: 'services',
    ending: '.service.ts',
    part: 'console',
    files: single(
      '.service.ts',
      ({ className: name }) => `import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

/** One method per route. */
@Injectable({ providedIn: 'root' })
export class ${name} {
  private readonly http = inject(HttpClient);

  list(): Observable<unknown[]> {
    return this.http.get<unknown[]>('/');
  }
}
`,
    ),
    test: ({ name, className: type }) => `import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ${type} } from './${name}.service';

describe('${type}', () => {
  it('loads the list', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const received: unknown[] = [];

    TestBed.inject(${type}).list().subscribe((items) => received.push(...items));
    TestBed.inject(HttpTestingController).expectOne('/').flush([1]);

    expect(received).toEqual([1]);
  });
});
`,
  },
  client: {
    folder: 'clients',
    ending: '.client.ts',
    part: 'backend',
    registration: { property: 'providers', name: className },
    files: single('.client.ts', injectable),
    test: todoTest('.client.ts'),
  },
  component: {
    folder: 'components',
    ending: '.component.ts',
    part: 'console',
    files: componentFiles,
    test: componentTest,
  },
  controller: {
    folder: 'controllers',
    ending: '.controller.ts',
    part: 'backend',
    registration: { property: 'controllers', name: className },
    files: single(
      '.controller.ts',
      ({ className: type, name }) => `import { Controller } from '@nestjs/common';

// Say who may call each route: @UsersRoles, @SignedIn, @RequireInteractiveSession, @ServiceAccess or @Public.
@Controller('${name}')
export class ${type} {}
`,
    ),
    test: todoTest('.controller.ts'),
  },
  dto: {
    folder: 'dto',
    ending: '.dto.ts',
    part: 'backend',
    files: single(
      '.dto.ts',
      ({ className: type }) => `import { IsString } from 'class-validator';

export class ${type} {
  @IsString()
  readonly name!: string;
}
`,
    ),
  },
  entity: {
    folder: 'entities',
    ending: '.entity.ts',
    part: 'backend',
    registration: { property: 'entities', name: className },
    files: single(
      '.entity.ts',
      ({ className: type, name, key }) => `import { Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('${`${key}_${name}`.replace(/-/g, '_')}')
export class ${type} {
  @PrimaryGeneratedColumn('uuid')
  id!: string;
}
`,
    ),
  },
  events: {
    folder: 'events',
    ending: '.events.ts',
    part: 'backend',
    registration: { property: 'events', single: true, name: ({ name }) => `${toConstantCase(name)}_EVENTS` },
    files: single(
      '.events.ts',
      ({ name }) => `/** Names are stored in webhook subscriptions and never change. */
export const ${toConstantCase(name)}_EVENTS = [] as const;
`,
    ),
  },
  guard: {
    folder: 'guards',
    ending: '.guard.ts',
    part: 'backend',
    registration: { property: 'providers', name: className },
    files: single(
      '.guard.ts',
      ({ className: type }) => `import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';

/** TODO: the rule beyond sign-in and role. */
@Injectable()
export class ${type} implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    return false;
  }
}
`,
    ),
    test: ({ name, className: type }) => `import type { ExecutionContext } from '@nestjs/common';

import { ${type} } from './${name}.guard';

describe('${type}', () => {
  it('refuses by default', () => {
    expect(new ${type}().canActivate({} as ExecutionContext)).toBe(false);
  });
});
`,
  },
  job: {
    folder: 'jobs',
    ending: '.job.ts',
    part: 'backend',
    registration: { property: 'jobs', name: ({ name }) => `${toConstantCase(name)}_JOB` },
    files: single(
      '.job.ts',
      ({ className: type, name }) => `import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

export interface ${type}Payload {
  id: string;
}

/** TODO: one sentence that says what the job does. It only loads the record and calls one service. */
@Injectable()
export class ${type}Runner implements JobRunner<${type}Payload> {
  async run(_payload: ${type}Payload): Promise<void> {
    return Promise.resolve();
  }
}

export const ${toConstantCase(name)}_JOB = defineJob<${type}Payload>({
  name: '${name}',
  queue: 'maintenance',
  id: ({ id }) => [id],
  run: ${type}Runner,
  timeout: '5m',
});
`,
    ),
    test: ({ name, className: type }) => `import { ${toConstantCase(name)}_JOB, ${type}Runner } from './${name}.job';

describe('${name} job', () => {
  it('runs in its queue', async () => {
    expect(${toConstantCase(name)}_JOB.queue).toBe('maintenance');
    await expect(new ${type}Runner().run({ id: '1' })).resolves.toBeUndefined();
  });
});
`,
  },
  listener: {
    folder: 'events',
    ending: '.listener.ts',
    part: 'backend',
    registration: { property: 'providers', name: className },
    files: single('.listener.ts', injectable),
    test: todoTest('.listener.ts'),
  },
  migration: {
    folder: 'migrations',
    ending: '.ts',
    part: 'backend',
    registration: { property: 'migrations', name: className },
    files: single(
      '.ts',
      ({ className: type }) => `import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ${type} implements MigrationInterface {
  async up(_queryRunner: QueryRunner): Promise<void> {
    throw new Error('Not written yet');
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    throw new Error('Not written yet');
  }
}
`,
    ),
  },
  page: { folder: 'pages', ending: '.component.ts', part: 'console', files: componentFiles, test: componentTest },
  repository: {
    folder: 'repositories',
    ending: '.repository.ts',
    part: 'backend',
    registration: { property: 'providers', name: className },
    files: single('.repository.ts', injectable),
    test: todoTest('.repository.ts'),
  },
  service: {
    folder: 'services',
    ending: '.service.ts',
    part: 'any',
    registration: { property: 'providers', name: className },
    files: single('.service.ts', injectable),
    test: todoTest('.service.ts'),
  },
  state: {
    folder: 'state',
    ending: '.reducer.ts',
    part: 'console',
    files: STATE_FILES,
    test: stateTest,
    moreTests: moreStateTests,
  },
  types: {
    folder: 'types',
    ending: '.types.ts',
    part: 'any',
    files: single(
      '.types.ts',
      ({ name }) => `export interface ${toPascalCase(name)} {
  id: string;
}
`,
    ),
  },
  utils: {
    folder: 'utils',
    ending: '.utils.ts',
    part: 'any',
    files: single('.utils.ts', ({ name }) => {
      const type = toPascalCase(name);

      return `/** TODO: one sentence that says what it calculates. */
export function to${type}(value: string): string {
  return value;
}
`;
    }),
    test: ({ name }) => `import { to${toPascalCase(name)} } from './${name}.utils';

describe('to${toPascalCase(name)}', () => {
  it('returns the value', () => {
    expect(to${toPascalCase(name)}('a')).toBe('a');
  });
});
`,
  },
  webhook: {
    folder: 'webhooks',
    ending: '.webhook.ts',
    part: 'backend',
    registration: { property: 'providers', name: className },
    files: single('.webhook.ts', injectable),
    test: todoTest('.webhook.ts'),
  },
  worker: {
    folder: 'workers',
    ending: '.worker.ts',
    part: 'backend',
    files: single(
      '.worker.ts',
      () => `import { parentPort } from 'node:worker_threads';

parentPort?.on('message', (message: unknown) => parentPort?.postMessage(message));
`,
    ),
    test: ({ name }) => `const port = { on: jest.fn(), postMessage: jest.fn() };

jest.mock('node:worker_threads', () => ({ parentPort: port }));

describe('${name} worker', () => {
  it('answers a message', async () => {
    await import('./${name}.worker');
    port.on.mock.calls[0][1]('question');
    expect(port.postMessage).toHaveBeenCalledWith('question');
  });
});
`,
  },
};
