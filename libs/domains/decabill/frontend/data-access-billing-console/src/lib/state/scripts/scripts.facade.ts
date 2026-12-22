import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import type { ScriptResponse, CreateScriptDto, ListParams, UpdateScriptDto } from '../../types/billing.types';

import {
  clearSelectedScript,
  createScript,
  deleteScript,
  loadScript,
  loadScripts,
  updateScript,
} from './scripts.actions';
import {
  selectActiveScripts,
  selectScriptLoading,
  selectScriptsCreating,
  selectScriptsDeleting,
  selectScriptsEntities,
  selectScriptsError,
  selectScriptsMutationError,
  selectScriptsLoading,
  selectScriptsLoadingAny,
  selectScriptsUpdating,
  selectSelectedScript,
} from './scripts.selectors';

@Injectable({
  providedIn: 'root',
})
export class ScriptsFacade {
  private readonly store = inject(Store);

  getScripts$(): Observable<ScriptResponse[]> {
    return this.store.select(selectScriptsEntities);
  }

  getActiveScripts$(): Observable<ScriptResponse[]> {
    return this.store.select(selectActiveScripts);
  }

  getSelectedScript$(): Observable<ScriptResponse | null> {
    return this.store.select(selectSelectedScript);
  }

  getScriptsLoading$(): Observable<boolean> {
    return this.store.select(selectScriptsLoading);
  }

  getScriptLoading$(): Observable<boolean> {
    return this.store.select(selectScriptLoading);
  }

  getScriptsCreating$(): Observable<boolean> {
    return this.store.select(selectScriptsCreating);
  }

  getScriptsUpdating$(): Observable<boolean> {
    return this.store.select(selectScriptsUpdating);
  }

  getScriptsDeleting$(): Observable<boolean> {
    return this.store.select(selectScriptsDeleting);
  }

  getScriptsLoadingAny$(): Observable<boolean> {
    return this.store.select(selectScriptsLoadingAny);
  }

  getScriptsError$(): Observable<string | null> {
    return this.store.select(selectScriptsError);
  }

  /** Failure of the last create / update / delete (`getScriptsError$` covers loads only). */
  getScriptsMutationError$(): Observable<string | null> {
    return this.store.select(selectScriptsMutationError);
  }

  loadScripts(params?: ListParams): void {
    this.store.dispatch(loadScripts({ params }));
  }

  loadScript(id: string): void {
    this.store.dispatch(loadScript({ id }));
  }

  createScript(script: CreateScriptDto): void {
    this.store.dispatch(createScript({ script }));
  }

  updateScript(id: string, script: UpdateScriptDto): void {
    this.store.dispatch(updateScript({ id, script }));
  }

  deleteScript(id: string): void {
    this.store.dispatch(deleteScript({ id }));
  }

  clearSelectedScript(): void {
    this.store.dispatch(clearSelectedScript());
  }
}
