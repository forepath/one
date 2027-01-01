import type { DynamicModule, ForwardReference, Provider, Type } from '@nestjs/common';

import { describeController, describeGateway, isGateway } from './access-list';
import type { LiveConnectionInfo, RouteAccess } from './access.types';

type ModuleImport = Type | DynamicModule | ForwardReference | Promise<DynamicModule> | undefined;

export interface CollectedAccess {
  controllers: Type[];
  gateways: Type[];
  routes: RouteAccess[];
  live: LiveConnectionInfo[];
}

/** Reads all controllers and live connections that a module brings, without starting the application. */
export async function collectAccess(root: ModuleImport): Promise<CollectedAccess> {
  const controllers = new Set<Type>();
  const gateways = new Set<Type>();
  const seen = new Set<unknown>();

  const visit = async (entry: ModuleImport): Promise<void> => {
    const resolved = await entry;

    if (!resolved) return;

    if ('forwardRef' in resolved) return visit(resolved.forwardRef() as ModuleImport);
    if (seen.has(resolved)) return;

    seen.add(resolved);

    const dynamic = 'module' in resolved ? resolved : undefined;
    const type = dynamic ? dynamic.module : (resolved as Type);
    const read = <T>(key: keyof Omit<DynamicModule, 'module' | 'global'>): T[] => [
      ...((Reflect.getMetadata(key, type) as T[] | undefined) ?? []),
      ...((dynamic?.[key] as T[] | undefined) ?? []),
    ];

    read<Type>('controllers').forEach((controller) => controllers.add(controller));

    for (const provider of read<Provider>('providers')) {
      const implementation = typeof provider === 'object' && 'useClass' in provider ? provider.useClass : provider;

      if (isGateway(implementation)) gateways.add(implementation);
    }

    for (const next of read<ModuleImport>('imports')) await visit(next);
  };

  await visit(root);

  return {
    controllers: [...controllers],
    gateways: [...gateways],
    routes: [...controllers].flatMap(describeController),
    live: [...gateways].map(describeGateway),
  };
}
