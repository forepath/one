import type { Event } from '../types/opencode-sdk.types';

/** The session an event belongs to. */
export function eventSessionIdOf(event: Event): string | undefined {
  switch (event.type) {
    case 'message.part.updated':
      return event.properties.part.sessionID;

    case 'message.updated': {
      const info = event.properties.info;

      return typeof info.sessionID === 'string' ? info.sessionID : undefined;
    }

    case 'session.idle':
    case 'session.error':
    case 'permission.updated':
      return event.properties.sessionID;
    case 'permission.asked':
    case 'permission.v2.asked':
    case 'question.asked':

    case 'question.v2.asked': {
      const payload = ('properties' in event && event.properties) || ('data' in event && event.data) || undefined;

      if (payload && typeof payload === 'object' && 'sessionID' in payload) {
        const sessionID = (payload as { sessionID?: unknown }).sessionID;

        return typeof sessionID === 'string' ? sessionID : undefined;
      }

      return undefined;
    }

    default:
      return undefined;
  }
}
