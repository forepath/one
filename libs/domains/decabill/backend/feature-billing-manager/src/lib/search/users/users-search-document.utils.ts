import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';
import type { UserEntity } from '@forepath/identity/backend';

export function mapUserToSearchDocument(user: UserEntity): TenantSearchDocument {
  return toSearchDocument('users', user, {
    email: user.email,
    role: user.role,
    // Intentionally omit password hashes and auth tokens
  });
}
