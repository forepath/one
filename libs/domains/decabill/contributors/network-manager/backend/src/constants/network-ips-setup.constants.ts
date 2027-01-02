import type { IpsSetupLimits } from '../types/network-ips.types';

export const SETUP_LIMITS: IpsSetupLimits = { installMs: 40 * 60_000, reachableMs: 10 * 60_000 };

/**
 * Rollout of a provided preset: a server takes one of the few places the customers share. An installation takes one to
 * three minutes; the rest is for the package lock of other add-ons.
 */
export const SHARED_SETUP_LIMITS: IpsSetupLimits = { installMs: 15 * 60_000, reachableMs: 3 * 60_000 };
