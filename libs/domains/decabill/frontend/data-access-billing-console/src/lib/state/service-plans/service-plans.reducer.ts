import { createReducer, on } from '@ngrx/store';

import type { ServicePlanResponse } from '../../types/billing.types';

import {
  clearSelectedServicePlan,
  createServicePlan,
  createServicePlanFailure,
  createServicePlanSuccess,
  deleteServicePlan,
  deleteServicePlanFailure,
  deleteServicePlanSuccess,
  loadServicePlan,
  loadServicePlanFailure,
  loadServicePlans,
  loadServicePlansBatch,
  loadServicePlansFailure,
  loadServicePlansSuccess,
  loadServicePlanSuccess,
  updateServicePlan,
  updateServicePlanFailure,
  updateServicePlanSuccess,
} from './service-plans.actions';

export interface ServicePlansState {
  entities: ServicePlanResponse[];
  selectedServicePlan: ServicePlanResponse | null;
  loading: boolean;
  loadingServicePlan: boolean;
  creating: boolean;
  updating: boolean;
  deleting: boolean;
  error: string | null;
  /** Failure of the last create / update / delete (the page shows it as a toast, `error` is for loads only). */
  mutationError: string | null;
}

export const initialServicePlansState: ServicePlansState = {
  entities: [],
  selectedServicePlan: null,
  loading: false,
  loadingServicePlan: false,
  creating: false,
  updating: false,
  deleting: false,
  error: null,
  mutationError: null,
};

export const servicePlansReducer = createReducer(
  initialServicePlansState,
  // Load Service Plans
  on(loadServicePlans, (state) => ({
    ...state,
    entities: [],
    loading: true,
    error: null,
  })),
  on(loadServicePlansBatch, (state, { accumulatedServicePlans }) => ({
    ...state,
    entities: accumulatedServicePlans,
    loading: true,
    error: null,
  })),
  on(loadServicePlansSuccess, (state, { servicePlans }) => ({
    ...state,
    entities: servicePlans,
    loading: false,
    error: null,
  })),
  on(loadServicePlansFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  // Load Service Plan by ID
  on(loadServicePlan, (state) => ({
    ...state,
    loadingServicePlan: true,
    error: null,
  })),
  on(loadServicePlanSuccess, (state, { servicePlan }) => {
    const existingIndex = state.entities.findIndex((sp) => sp.id === servicePlan.id);
    const entities =
      existingIndex >= 0
        ? state.entities.map((sp) => (sp.id === servicePlan.id ? servicePlan : sp))
        : [...state.entities, servicePlan];

    return {
      ...state,
      entities,
      selectedServicePlan: servicePlan,
      loadingServicePlan: false,
      error: null,
    };
  }),
  on(loadServicePlanFailure, (state, { error }) => ({
    ...state,
    loadingServicePlan: false,
    error,
  })),
  // Create Service Plan
  on(createServicePlan, (state) => ({
    ...state,
    creating: true,
    mutationError: null,
  })),
  on(createServicePlanSuccess, (state, { servicePlan }) => ({
    ...state,
    entities: [...state.entities, servicePlan],
    selectedServicePlan: servicePlan,
    creating: false,
    mutationError: null,
  })),
  on(createServicePlanFailure, (state, { error }) => ({
    ...state,
    creating: false,
    mutationError: error,
  })),
  // Update Service Plan
  on(updateServicePlan, (state) => ({
    ...state,
    updating: true,
    mutationError: null,
  })),
  on(updateServicePlanSuccess, (state, { servicePlan }) => ({
    ...state,
    entities: state.entities.map((sp) => (sp.id === servicePlan.id ? servicePlan : sp)),
    selectedServicePlan: state.selectedServicePlan?.id === servicePlan.id ? servicePlan : state.selectedServicePlan,
    updating: false,
    mutationError: null,
  })),
  on(updateServicePlanFailure, (state, { error }) => ({
    ...state,
    updating: false,
    mutationError: error,
  })),
  // Delete Service Plan
  on(deleteServicePlan, (state) => ({
    ...state,
    deleting: true,
    mutationError: null,
  })),
  on(deleteServicePlanSuccess, (state, { id }) => ({
    ...state,
    entities: state.entities.filter((sp) => sp.id !== id),
    selectedServicePlan: state.selectedServicePlan?.id === id ? null : state.selectedServicePlan,
    deleting: false,
    mutationError: null,
  })),
  on(deleteServicePlanFailure, (state, { error }) => ({
    ...state,
    deleting: false,
    mutationError: error,
  })),
  // Clear Selected Service Plan
  on(clearSelectedServicePlan, (state) => ({
    ...state,
    selectedServicePlan: null,
  })),
);
