import { defineJob } from '@forepath/shared/backend/util-queue';
import { contributorApi, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';
import { Inject, Injectable, Logger, Module, Optional } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { checkRegistrations } from './check-registrations';
import { accept, defineContributionType } from './contribution-type';
import { defineContributorApplication } from './contributor-application';
import { job } from './contributor-job';
import { provideApi, type Registration } from './registration.types';
import { Registrations } from './registrations';
import { RegistrationsModule } from './registrations.module';

interface GreetingApi {
  greet(): string;
}

interface Greeter {
  greet(): string;
}

const GREETING_API = contributorApi<GreetingApi>('greeting');

@Injectable()
class Words {
  readonly word = 'Hello';
}

@Injectable()
class GreetingApiService implements GreetingApi {
  constructor(private readonly words: Words) {}

  greet = (): string => this.words.word;
}

@Injectable()
class PoliteGreeter implements Greeter {
  constructor(@Optional() @Inject(GREETING_API) private readonly greeting: GreetingApi | null) {}

  greet = (): string => `${this.greeting?.greet() ?? 'Good day'}!`;
}

@Injectable()
class GreetJob {
  constructor(private readonly greeter: PoliteGreeter) {}

  run = async (): Promise<void> => void this.greeter.greet();
}

@Injectable()
class GreetFinder {
  constructor(readonly greeter: PoliteGreeter) {}

  find = async (): Promise<object[]> => [];
}

@Injectable()
class GreeterRegistry {
  readonly greeters: string[] = [];
}

@Module({ providers: [GreeterRegistry], exports: [GreeterRegistry] })
class HostModule {}

const greeter = defineContributionType<Greeter>({
  id: 'app.greeter',
  validate: (value) => (typeof value.greet === 'function' ? null : 'it cannot greet'),
});
const application = defineContributorApplication({
  id: 'app',
  apiVersions: [1],
  families: [],
  accepts: [
    accept(greeter, (host, value) => {
      host.get(GreeterRegistry).greeters.push(`${host.registration.key}: ${value.greet()}`);
    }),
  ],
});
const contributor = application.defineContributor;
const greeting = contributor({
  key: 'greeting',
  displayName: 'Greeting',
  apiVersion: 1,
  providers: [Words, GreetingApiService],
  provides: [provideApi(GREETING_API, GreetingApiService)],
  contributes: [greeter({ greet: () => 'plain' })],
});
const polite = contributor({
  key: 'polite',
  displayName: 'Polite',
  apiVersion: 1,
  optional: [GREETING_API],
  jobs: [job('greet', { every: 1000, run: GreetJob })],
  contributes: [greeter(PoliteGreeter)],
});

async function start(builtIn: Registration[], external: Registration[] = []) {
  const set = checkRegistrations({
    application,
    builtIn,
    external: external.map((registration) => ({ registration, publicRoutes: [] })),
  });
  const module = await Test.createTestingModule({
    imports: [RegistrationsModule.forRoot(application, set, [HostModule])],
  }).compile();

  await module.init();

  return module;
}

describe('RegistrationsModule', () => {
  it('registers the contributions in the order of the relations', async () => {
    const module = await start([polite, greeting]);

    expect(module.get(GreeterRegistry, { strict: false }).greeters).toEqual(['greeting: plain', 'polite: Hello!']);
    await module.close();
  });

  it('works without an optional one', async () => {
    const module = await start([polite]);

    expect(module.get(GreeterRegistry, { strict: false }).greeters).toEqual(['polite: Good day!']);
    await module.close();
  });

  it('provides the finder and the runner of a queue job', async () => {
    const module = await start([
      {
        ...polite,
        queueJobs: [defineJob({ name: 'greet', queue: 'q', find: GreetFinder, run: GreetJob, timeout: '1m' })],
      },
    ]);

    expect(module.get(GreetFinder, { strict: false })).toBeInstanceOf(GreetFinder);
    await module.close();
  });

  it('finds the classes of a registration, such as its jobs', async () => {
    const module = await start([polite]);
    const registrations = module.get(Registrations, { strict: false });

    expect(registrations.instanceOf(polite, polite.jobs![0].run)).toBeInstanceOf(GreetJob);
    expect(() => registrations.instanceOf(greeting, Words)).toThrow('"greeting" is not running');
    await module.close();
  });

  it('lists what was added to the extension point of a contributor, classes as instances', async () => {
    const choir = extensionPoint<Greeter>('greeting', 'choir');
    const singer = contributor({
      key: 'singer',
      displayName: 'Singer',
      apiVersion: 1,
      optional: [GREETING_API],
      contributes: [choir(PoliteGreeter), choir({ greet: () => 'La' })],
    });
    const module = await start([singer, greeting]);
    const added = module.get(Registrations, { strict: false }).contributions(choir);

    expect(added.map(({ registration, value }) => `${registration.key}: ${value.greet()}`)).toEqual([
      'singer: Hello!',
      'singer: La',
    ]);
    await module.close();
  });

  it('keeps everything except the interfaces private', async () => {
    @Injectable()
    class Curious {
      constructor(readonly words: Words) {}
    }

    const curious = contributor({ key: 'curious', displayName: 'Curious', apiVersion: 1, providers: [Curious] });

    await expect(start([greeting, curious])).rejects.toThrow(/CuriousContributorModule/);
  });

  it('says which package is missing and why', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const module = await start([], [contributor({ key: 'late', displayName: 'Late', apiVersion: 9 })]);

    expect(error).toHaveBeenCalledWith(expect.stringContaining('The package "late" is not loaded: it needs version 9'));
    await module.close();
  });

  it('checks classes once they exist', async () => {
    @Injectable()
    class Silent {}

    const silent = contributor({
      key: 'silent',
      displayName: 'Silent',
      apiVersion: 1,
      contributes: [{ type: 'app.greeter', value: Silent }],
    });

    await expect(start([silent])).rejects.toThrow('"silent" has a wrong app.greeter: it cannot greet');
  });
});
