import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import type { Observable } from 'rxjs';

import * as KnowledgeActions from './knowledge.actions';
import {
  selectKnowledgeActivity,
  selectKnowledgeActivityLoading,
  selectKnowledgeError,
  selectKnowledgeMutationError,
  selectKnowledgeLoading,
  selectKnowledgeMutatingIds,
  selectKnowledgeRelations,
  selectKnowledgeRelationsLoading,
  selectKnowledgeSelectedNode,
  selectKnowledgeSelectedNodeId,
  selectKnowledgeTree,
} from './knowledge.selectors';
import type {
  CreateKnowledgeNodeDto,
  CreateKnowledgeRelationDto,
  KnowledgeRelationSourceType,
  AttachmentResponseDto,
  UpdateKnowledgeNodeDto,
  UploadKnowledgeTextDto,
} from './knowledge.types';

@Injectable()
export class KnowledgeFacade {
  private readonly store = inject(Store);

  readonly tree$ = this.store.select(selectKnowledgeTree);
  readonly loading$ = this.store.select(selectKnowledgeLoading);
  readonly mutatingIds$ = this.store.select(selectKnowledgeMutatingIds);
  /** Load failures (page alert). */
  readonly error$ = this.store.select(selectKnowledgeError);
  /** Failure of the last create / upload / update / duplicate / delete / relation change (a toast). */
  readonly mutationError$: Observable<string | null> = this.store.select(selectKnowledgeMutationError);
  readonly relations$ = this.store.select(selectKnowledgeRelations);
  readonly relationsLoading$ = this.store.select(selectKnowledgeRelationsLoading);
  readonly activity$ = this.store.select(selectKnowledgeActivity);
  readonly activityLoading$ = this.store.select(selectKnowledgeActivityLoading);
  readonly selectedNodeId$ = this.store.select(selectKnowledgeSelectedNodeId);
  readonly selectedNode$ = this.store.select(selectKnowledgeSelectedNode);

  loadTree(clientId: string, search?: string): void {
    this.store.dispatch(KnowledgeActions.loadKnowledgeTree({ clientId, search }));
  }

  selectNode(nodeId: string | null): void {
    this.store.dispatch(KnowledgeActions.selectKnowledgeNode({ nodeId }));
  }

  createNode(dto: CreateKnowledgeNodeDto): void {
    this.store.dispatch(KnowledgeActions.createKnowledgeNode({ dto }));
  }

  uploadTextFiles(dto: UploadKnowledgeTextDto): void {
    this.store.dispatch(KnowledgeActions.uploadKnowledgeTextFiles({ dto }));
  }

  updateNode(id: string, dto: UpdateKnowledgeNodeDto): void {
    this.store.dispatch(KnowledgeActions.updateKnowledgeNode({ id, dto }));
  }

  duplicateNode(id: string): void {
    this.store.dispatch(KnowledgeActions.duplicateKnowledgeNode({ id }));
  }

  deleteNode(id: string, releaseExternalSyncMarker?: boolean): void {
    this.store.dispatch(KnowledgeActions.deleteKnowledgeNode({ id, releaseExternalSyncMarker }));
  }

  loadRelations(clientId: string, sourceType: KnowledgeRelationSourceType, sourceId: string): void {
    this.store.dispatch(KnowledgeActions.loadKnowledgeRelations({ clientId, sourceType, sourceId }));
  }

  createRelation(dto: CreateKnowledgeRelationDto): void {
    this.store.dispatch(KnowledgeActions.createKnowledgeRelation({ dto }));
  }

  deleteRelation(id: string): void {
    this.store.dispatch(KnowledgeActions.deleteKnowledgeRelation({ id }));
  }

  loadActivity(pageId: string): void {
    this.store.dispatch(KnowledgeActions.loadKnowledgeActivity({ pageId }));
  }

  addAttachment(pageId: string, attachment: AttachmentResponseDto): void {
    this.store.dispatch(KnowledgeActions.knowledgeAttachmentAdded({ pageId, attachment }));
  }

  removeAttachment(pageId: string, attachmentId: string): void {
    this.store.dispatch(KnowledgeActions.knowledgeAttachmentRemoved({ pageId, attachmentId }));
  }
}
