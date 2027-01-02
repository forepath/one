import { Logger, Module, type OnModuleInit, type Type } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';

import { describeController, describeGateway, findAccessProblems, isGateway } from './access-list';

const withoutMarking = new WeakSet<Type>();

/**
 * External packages from the time before the markings keep working: their routes are open to every signed-in user as
 * before, and the log names them.
 */
export function allowMissingMarking(types: readonly Type[]): void {
  types.forEach((type) => withoutMarking.add(type));
}

function findProblems(types: readonly Type[]): string[] {
  return findAccessProblems(
    types.filter((type) => !isGateway(type)).flatMap(describeController),
    types.filter(isGateway).map(describeGateway),
  );
}

/**
 * Stops the start of the application if a route or a live connection does not say who may use it. Otherwise a marking
 * that gets lost would open a route to every signed-in user, and nobody would notice.
 */
@Module({ imports: [DiscoveryModule] })
export class AccessCheckModule implements OnModuleInit {
  private readonly logger = new Logger(AccessCheckModule.name);

  constructor(private readonly discovery: DiscoveryService) {}

  onModuleInit(): void {
    const typesOf = (wrappers: { metatype: unknown }[]): Type[] =>
      wrappers.map(({ metatype }) => metatype).filter((type): type is Type => typeof type === 'function');
    const types = [
      ...new Set([
        ...typesOf(this.discovery.getControllers()),
        ...typesOf(this.discovery.getProviders()).filter(isGateway),
      ]),
    ];
    const problems = findProblems(types.filter((type) => !withoutMarking.has(type)));

    findProblems(types.filter((type) => withoutMarking.has(type))).forEach((problem) =>
      this.logger.warn(`External package: ${problem}`),
    );

    if (problems.length > 0) {
      throw new Error(`Access is not declared:\n- ${problems.join('\n- ')}`);
    }
  }
}
