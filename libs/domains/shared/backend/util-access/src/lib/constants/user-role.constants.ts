import { UserRole } from '../user-role.types';

/**
 * Roles with access to the administration UI / API: admins and managers.
 * Managers may do everything admins can, except the routes reserved to {@link UserRole.ADMIN}
 * (tenant / system settings, identity apps) and managing the accounts of managers and admins.
 */
export const ADMINISTRATIVE_USER_ROLES: readonly UserRole[] = [UserRole.ADMIN, UserRole.MANAGER];

/** Stable message when a manager targets an account they may not manage. */
export const USER_ACCOUNT_MANAGEMENT_FORBIDDEN_MESSAGE = 'Managers can only manage accounts of regular users';

/** Stable message when a manager tries to grant a role other than `user`. */
export const USER_ROLE_ASSIGNMENT_FORBIDDEN_MESSAGE = 'Managers can only assign the user role';
