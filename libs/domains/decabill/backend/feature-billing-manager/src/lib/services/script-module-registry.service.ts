import { ScriptModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

/**
 * Registry of script code modules (DYNAMIC_SCRIPT_MODULES).
 * Declarative tabs on the config entity are merged separately at item-detail time.
 */
@Injectable()
export class ScriptModuleRegistryService {
  private readonly modules = new Map<string, ScriptModule>();

  register(module: ScriptModule): void {
    this.modules.set(module.key, module);
  }

  get(key: string): ScriptModule | undefined {
    return this.modules.get(key);
  }

  has(key: string): boolean {
    return this.modules.has(key);
  }

  list(): ScriptModule[] {
    return Array.from(this.modules.values());
  }
}
