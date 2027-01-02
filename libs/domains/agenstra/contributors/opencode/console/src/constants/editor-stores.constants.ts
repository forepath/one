import type { Provider } from '@angular/core';

import { McpSearchStore } from '../components/catalog-typeahead/mcp-search.store';
import { ProviderSearchStore } from '../components/catalog-typeahead/provider-search.store';
import { AllowDenyStore } from '../components/configuration-editor/allow-deny.store';
import { CatalogStore } from '../components/configuration-editor/catalog.store';
import { DraftStore } from '../components/configuration-editor/draft.store';
import { EditorContextStore } from '../components/configuration-editor/editor-context.store';
import { EditorSessionStore } from '../components/configuration-editor/editor-session.store';
import { EntriesStore } from '../components/configuration-editor/entries.store';
import { ListsStore } from '../components/configuration-editor/lists.store';
import { LocksStore } from '../components/configuration-editor/locks.store';
import { RawJsonStore } from '../components/configuration-editor/raw-json.store';
import { SecretsStore } from '../components/configuration-editor/secrets.store';
import { ValuesStore } from '../components/configuration-editor/values.store';
import { DefaultModelStore } from '../components/default-model/default-model.store';
import { SecurityPolicyStore } from '../components/egress-section/security-policy.store';
import { McpRuntimeStore } from '../components/mcp-runtime/mcp-runtime.store';
import { McpServersStore } from '../components/mcp-section/mcp-servers.store';
import { ModelListsStore } from '../components/models-section/model-lists.store';
import { PluginsStore } from '../components/plugins-section/plugins.store';
import { ProvidersStore } from '../components/providers-section/providers.store';

/** Everything that one editor keeps. Each editor has its own. */
export const EDITOR_STORES: Provider[] = [
  AllowDenyStore,
  CatalogStore,
  DefaultModelStore,
  DraftStore,
  EditorContextStore,
  EditorSessionStore,
  EntriesStore,
  ListsStore,
  LocksStore,
  McpRuntimeStore,
  McpSearchStore,
  McpServersStore,
  ModelListsStore,
  PluginsStore,
  ProviderSearchStore,
  ProvidersStore,
  RawJsonStore,
  SecretsStore,
  SecurityPolicyStore,
  ValuesStore,
];
