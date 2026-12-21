/**
 * friendlyError.ts
 *
 * Converts raw Supabase / PostgREST / network error messages into
 * short, plain-English messages that are safe to show any user.
 *
 * Usage:
 *   import { friendlyError } from '../lib/friendlyError';
 *   notify(`⚠️ ${friendlyError(error)}`);
 */

const PATTERNS: Array<{ match: RegExp | string; message: string }> = [
  // Schema / column issues
  { match: /could not find.*column/i,          message: 'A required field is missing from the database. Please contact support.' },
  { match: /schema cache/i,                    message: 'The database schema is out of date. Please refresh or contact support.' },
  { match: /column.*does not exist/i,          message: 'A database column is missing. Please contact support.' },
  { match: /relation.*does not exist/i,        message: 'A required database table is missing. Please contact support.' },
  { match: /42P01/,                            message: 'A database table is missing. Please contact support.' },

  // Auth / permissions
  { match: /row-level security/i,              message: 'Permission denied by the system database security rules.' },
  { match: /new row violates.*policy/i,        message: 'This action was blocked by a database security rule.' },
  { match: /JWT/i,                             message: 'Your session has expired. Please refresh the page and try again.' },
  { match: /invalid api key/i,                 message: 'Invalid server credentials. Please contact support.' },
  { match: /401/,                              message: 'Not authorised. Please refresh the page and log in again.' },
  { match: /403/,                              message: 'You do not have permission to perform this action.' },

  // Storage / images
  { match: /bucket.*not found/i,               message: 'The image storage container does not exist. Please contact support.' },
  { match: /storage.*quota/i,                  message: 'Storage quota exceeded. Please free up space in your cloud account.' },
  { match: /payload too large/i,               message: 'The file is too large to upload. Please use a file under 5 MB.' },
  { match: /mime type/i,                       message: 'That file type is not allowed. Please upload a JPEG, PNG, or WebP image.' },
  { match: /blob.*url/i,                       message: 'This image is only stored locally and cannot be seen by other devices. Use the Upload button to save it to cloud storage.' },

  // Duplicate / conflict
  { match: /duplicate key/i,                   message: 'This item already exists in the database. Try saving with a different name or ID.' },
  { match: /unique.*constraint/i,              message: 'A record with this ID or name already exists. Please use a unique name.' },
  { match: /23505/,                            message: 'A duplicate entry was found. This item may already exist.' },

  // Network
  { match: /failed to fetch/i,                 message: 'Could not reach the server. Check your internet connection and try again.' },
  { match: /network request failed/i,          message: 'Network error. Please check your internet connection and try again.' },
  { match: /timeout/i,                         message: 'The request timed out. Please check your connection and try again.' },
  { match: /502|503|504/,                      message: 'The server is temporarily unavailable. Please try again in a moment.' },

  // Validation
  { match: /not.*null.*violates/i,             message: 'A required field is empty. Please fill in all required fields before saving.' },
  { match: /invalid input syntax/i,            message: 'One of the values entered is in the wrong format. Please check your inputs.' },
  { match: /value too long/i,                  message: 'One of the values is too long. Please shorten it and try again.' },
];

/** Error codes our own database functions use for messages written for people. */
const USER_MESSAGE_CODES = new Set(['22023', 'P0409', 'P0429', 'P0401', 'P0001', '42501']);

export function isReauthRequired(err: unknown): boolean {
  const raw = typeof err === 'object' && err !== null && 'message' in err ? String((err as any).message) : String(err ?? '');
  return raw.includes('REAUTH_REQUIRED');
}

export function friendlyError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as any).message)
      : String(err);
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as any).code) : '';

  // Messages raised on purpose by the store's database functions are safe to show.
  if (USER_MESSAGE_CODES.has(code) && raw.length <= 200 && !/permission denied for/i.test(raw)) {
    return raw.replace(/^REAUTH_REQUIRED:\s*/, '');
  }

  // Full details only in the browser console, never on screen.
  if (import.meta.env.DEV) console.error('[DB Error]', err);

  for (const { match, message } of PATTERNS) {
    if (typeof match === 'string' ? raw.includes(match) : match.test(raw)) {
      return message;
    }
  }
  if (/permission denied/i.test(raw)) return 'You do not have permission to do that.';
  return 'Something went wrong. Please try again, or contact us if it keeps happening.';
}
