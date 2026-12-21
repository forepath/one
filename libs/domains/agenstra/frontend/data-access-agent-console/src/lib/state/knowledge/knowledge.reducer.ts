import { createReducer, on } from '@ngrx/store';

import * as KnowledgeActions from './knowledge.actions';
import type { KnowledgeNodeDto, KnowledgePageActivityDto, KnowledgeRelationDto } from './knowledge.types';

export interface KnowledgeState {
  activeClientId: string | null;
  selectedNodeId: string | null;
  tree: KnowledgeNodeDto[];
  relations: KnowledgeRelationDto[];
  activity: KnowledgePageActivityDto[];
  relationsLoading: boolean;
  activityLoading: boolean;
  loading: boolean;
  /** Node ids currently being created/updated/duplicated/deleted (row busy UI). */
  mutatingIds: ReadonlySet<string>;
  error: string | null;
  /** Failure of the last mutation (toast on the page, inline in an open dialog); `error` is for loads. */
  mutationError: string | null;
}

export const initialKnowledgeState: KnowledgeState = {
  activeClientId: null,
  selectedNodeId: null,
  tree: [],
  relations: [],
  activity: [],
  relationsLoading: false,
  activityLoading: false,
  loading: false,
  mutatingIds: new Set(),
  error: null,
  mutationError: null,
};

function withMutatingId(state: KnowledgeState, id: string): ReadonlySet<string> {
  const next = new Set(state.mutatingIds);

  next.add(id);

  return next;
}

function withoutMutatingId(state: KnowledgeState, id: string): ReadonlySet<string> {
  if (!state.mutatingIds.has(id)) {
    return state.mutatingIds;
  }

  const next = new Set(state.mutatingIds);

  next.delete(id);

  return next;
}

function updateNodeAttachments(
  node: KnowledgeNodeDto,
  pageId: string,
  update: (attachments: NonNullable<KnowledgeNodeDto['attachments']>) => NonNullable<KnowledgeNodeDto['attachments']>,
): KnowledgeNodeDto {
  const nextChildren = node.children?.map((child) => updateNodeAttachments(child, pageId, update));

  if (node.id !== pageId) return nextChildren === node.children ? node : { ...node, children: nextChildren };

  return {
    ...node,
    attachments: update(node.attachments ?? []),
    children: nextChildren ?? node.children,
  };
}

export const knowledgeReducer = createReducer(
  initialKnowledgeState,
  on(KnowledgeActions.loadKnowledgeTree, (state, { clientId }) => ({
    ...state,
    activeClientId: clientId,
    loading: true,
    error: null,
  })),
  on(KnowledgeActions.loadKnowledgeTreeSuccess, (state, { clientId, tree }) => ({
    ...state,
    activeClientId: clientId,
    tree,
    loading: false,
    error: null,
  })),
  on(KnowledgeActions.loadKnowledgeRelations, (state) => ({
    ...state,
    relationsLoading: true,
    error: null,
  })),
  on(KnowledgeActions.loadKnowledgeRelationsSuccess, (state, { relations }) => ({
    ...state,
    relations,
    relationsLoading: false,
    error: null,
  })),
  on(KnowledgeActions.loadKnowledgeRelationsFailure, (state, { error }) => ({
    ...state,
    relationsLoading: false,
    error,
  })),
  on(KnowledgeActions.loadKnowledgeActivity, (state) => ({
    ...state,
    activityLoading: true,
    error: null,
  })),
  on(KnowledgeActions.loadKnowledgeActivitySuccess, (state, { pageId, activity }) => ({
    ...state,
    activity: state.selectedNodeId === pageId ? activity : state.activity,
    activityLoading: false,
    error: null,
  })),
  on(KnowledgeActions.loadKnowledgeActivityFailure, (state, { error }) => ({
    ...state,
    activityLoading: false,
    error,
  })),
  on(KnowledgeActions.knowledgeAttachmentAdded, (state, { pageId, attachment }) => {
    const append = (attachments: NonNullable<KnowledgeNodeDto['attachments']>) => {
      const withoutDup = attachments.filter((a) => a.id !== attachment.id);

      return [...withoutDup, attachment];
    };

    return { ...state, tree: state.tree.map((node) => updateNodeAttachments(node, pageId, append)) };
  }),
  on(KnowledgeActions.knowledgeAttachmentRemoved, (state, { pageId, attachmentId }) => {
    const remove = (attachments: NonNullable<KnowledgeNodeDto['attachments']>) =>
      attachments.filter((a) => a.id !== attachmentId);

    return { ...state, tree: state.tree.map((node) => updateNodeAttachments(node, pageId, remove)) };
  }),
  on(KnowledgeActions.loadKnowledgeTreeFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(KnowledgeActions.selectKnowledgeNode, (state, { nodeId }) => ({
    ...state,
    selectedNodeId: nodeId,
    ...(nodeId ? {} : { activity: [] }),
  })),
  on(KnowledgeActions.createKnowledgeNode, (state) => ({ ...state, loading: true, mutationError: null })),
  on(KnowledgeActions.uploadKnowledgeTextFiles, (state) => ({ ...state, loading: true, mutationError: null })),
  on(KnowledgeActions.updateKnowledgeNode, (state, { id }) => ({
    ...state,
    loading: true,
    mutationError: null,
    mutatingIds: withMutatingId(state, id),
  })),
  on(KnowledgeActions.duplicateKnowledgeNode, (state, { id }) => ({
    ...state,
    loading: true,
    mutationError: null,
    mutatingIds: withMutatingId(state, id),
  })),
  on(KnowledgeActions.deleteKnowledgeNode, (state, { id }) => ({
    ...state,
    loading: true,
    mutationError: null,
    mutatingIds: withMutatingId(state, id),
  })),
  on(KnowledgeActions.createKnowledgeNodeSuccess, (state) => ({ ...state, loading: false, mutationError: null })),
  on(KnowledgeActions.uploadKnowledgeTextFilesSuccess, (state) => ({ ...state, loading: false, mutationError: null })),
  on(KnowledgeActions.updateKnowledgeNodeSuccess, (state, { node }) => ({
    ...state,
    loading: false,
    mutationError: null,
    mutatingIds: withoutMutatingId(state, node.id),
  })),
  on(KnowledgeActions.duplicateKnowledgeNodeSuccess, (state, { sourceId }) => ({
    ...state,
    loading: false,
    mutationError: null,
    mutatingIds: withoutMutatingId(state, sourceId),
  })),
  on(KnowledgeActions.deleteKnowledgeNodeSuccess, (state, { id }) => ({
    ...state,
    selectedNodeId: state.selectedNodeId === id ? null : state.selectedNodeId,
    activity: state.selectedNodeId === id ? [] : state.activity,
    loading: false,
    mutationError: null,
    mutatingIds: withoutMutatingId(state, id),
  })),
  on(KnowledgeActions.createKnowledgeNodeFailure, (state, { error }) => ({
    ...state,
    loading: false,
    mutationError: error,
  })),
  on(KnowledgeActions.uploadKnowledgeTextFilesFailure, (state, { error }) => ({
    ...state,
    loading: false,
    mutationError: error,
  })),
  on(KnowledgeActions.updateKnowledgeNodeFailure, (state, { id, error }) => ({
    ...state,
    loading: false,
    mutationError: error,
    mutatingIds: withoutMutatingId(state, id),
  })),
  on(KnowledgeActions.duplicateKnowledgeNodeFailure, (state, { sourceId, error }) => ({
    ...state,
    loading: false,
    mutationError: error,
    mutatingIds: withoutMutatingId(state, sourceId),
  })),
  on(KnowledgeActions.deleteKnowledgeNodeFailure, (state, { id, error }) => ({
    ...state,
    loading: false,
    mutationError: error,
    mutatingIds: withoutMutatingId(state, id),
  })),
  on(
    KnowledgeActions.createKnowledgeRelationFailure,
    KnowledgeActions.deleteKnowledgeRelationFailure,
    (state, { error }) => ({
      ...state,
      relationsLoading: false,
      mutationError: error,
    }),
  ),
  on(KnowledgeActions.createKnowledgeRelationSuccess, (state, { relation }) => ({
    ...state,
    relations: state.relations.some((r) => r.id === relation.id) ? state.relations : [...state.relations, relation],
    mutationError: null,
  })),
  on(KnowledgeActions.deleteKnowledgeRelationSuccess, (state, { id }) => ({
    ...state,
    relations: state.relations.filter((r) => r.id !== id),
    mutationError: null,
  })),
  on(KnowledgeActions.prependKnowledgeActivity, (state, { activity }) => {
    if (state.selectedNodeId !== activity.pageId) {
      return state;
    }

    if (state.activity.some((row) => row.id === activity.id)) {
      return state;
    }

    return { ...state, activity: [activity, ...state.activity] };
  }),
);
