import { applyDecorators, SetMetadata } from '@nestjs/common';

import { ACCESS_KEY, IS_PUBLIC_KEY } from './access.constants';
import type { DeclaredAccess, LiveConnectionAccess, OpenAccess } from './access.types';

const declare = (access: DeclaredAccess) => SetMetadata(ACCESS_KEY, access);

/** Open to everyone, without sign-in. Says why, and what protects the route instead. */
export const Public = (open: OpenAccess) =>
  applyDecorators(SetMetadata(IS_PUBLIC_KEY, true), declare({ kind: 'public', ...open }));

/**
 * Open to every signed-in user. The guards cannot know who owns a record, so the service has to check that.
 * Not needed next to `@UsersRoles` and `@RequireInteractiveSession`, which already say who the route is for.
 */
export const SignedIn = () => declare({ kind: 'signedIn' });

/**
 * For another of our backends, or for a server that proves who it is. Without `checkedBy`, the sign-in guards check the
 * sender. With it, they let the request pass, and the route checks the sender itself.
 */
export const ServiceAccess = (checkedBy?: string) =>
  checkedBy
    ? applyDecorators(
        SetMetadata(IS_PUBLIC_KEY, true),
        declare({ kind: 'service', reason: 'The sender has no user account', protectedBy: checkedBy }),
      )
    : declare({ kind: 'service' });

/** Says who may open a live connection, and which permission each message needs. */
export const LiveConnection = (access: LiveConnectionAccess) => SetMetadata(ACCESS_KEY, access);
