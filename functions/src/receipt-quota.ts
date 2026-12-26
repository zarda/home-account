/**
 * The decisions behind the receipt-image quota, kept apart from the triggers
 * that act on them: this module has no imports and no I/O, so the parsing and
 * the per-tier arithmetic are unit-testable while the wiring (./index) stays
 * thin around them — the same split as ./compose-feedback-email.
 *
 * The quota was client-side only, which fails open: a raw SDK client ignored
 * the tier limit entirely. The count these helpers feed is the authoritative
 * one, written by the storage triggers and read by the rules that enforce it.
 * It leans on nothing an account can write or withhold: the tier is a field
 * the rules let no client write, and an account with no profile is counted
 * all the same.
 */

/**
 * Remote Config parameter keys. These must stay identical to the client's
 * (src/app/core/services/remote-config.service.ts) or the two halves of the
 * quota would read different numbers and disagree about who is over it.
 */
export const RC_FREE_TIER_RECEIPT_IMAGE_LIMIT = 'free_tier_receipt_image_limit';
export const RC_PREMIUM_RECEIPT_IMAGE_LIMIT = 'premium_receipt_image_limit';

/** Mirrors FREE_TIER_RECEIPT_IMAGE_LIMIT in src/app/models/user.model.ts. */
export const FALLBACK_FREE_LIMIT = 200;

/**
 * 0 is the "unlimited" sentinel, matching the client's in-app default. It is
 * stored verbatim rather than expanded to Infinity: the limit is written to
 * Firestore and read back by security rules, and neither JSON nor a rules
 * expression carries an infinity.
 */
export const FALLBACK_PREMIUM_LIMIT = 0;

/**
 * Where an account's tier is stored, as a field path of its profile. The
 * operator writes it, through the console or the Admin SDK; firestore.rules
 * refuses a client's write of the path's first segment on a create and on an
 * update, and ./receipt-client-mirrors.test holds the two to each other.
 */
export const TIER_FIELD_PATH = 'subscription.tier';

/** The per-tier limits in force, resolved from the template or the fallbacks. */
export interface TierLimits {
  free: number;
  /** 0 means unlimited. */
  premium: number;
}

/**
 * The subset of `RemoteConfigTemplate['parameters']` this module reads.
 * Declared structurally so the module keeps its no-import property; the
 * admin SDK's own type is assignable to it.
 */
export type TemplateParameters = Record<
  string,
  {
    defaultValue?: unknown;
    conditionalValues?: unknown;
  }
>;

/** Where one user's receipt objects live. The single source of that shape. */
export function receiptPrefixFor(userId: string): string {
  return `users/${userId}/receipts/`;
}

/**
 * The owner of a receipt object, or null when the name is not a receipt.
 *
 * Every object event in the bucket invokes the triggers — a v2 storage
 * trigger cannot filter by path prefix server-side — so this is the only
 * thing standing between an unrelated upload and a pointless recount.
 *
 * A name with extra segments under the prefix still resolves to its owner.
 * storage.rules only admits single-segment names, so a client cannot create
 * one, but `getFiles({ prefix })` would count it if something else did:
 * accepting it here keeps the guard and the count over the same set.
 *
 * An owner of `.` or `..` is refused: a uid is opaque, never a relative path
 * segment, and one would send the `users/{userId}/quota/...` write somewhere
 * else entirely. storage.rules already pins the owner to request.auth.uid;
 * this states that constraint rather than leaving it inferred.
 */
export function receiptOwnerOf(objectName: string): string | null {
  const segments = objectName.split('/');
  if (segments.length < 4) return null;
  if (segments[0] !== 'users' || segments[2] !== 'receipts') return null;

  const userId = segments[1];
  if (!userId || !segments.slice(3).join('/')) return null;
  if (userId === '.' || userId === '..') return null;
  return userId;
}

/**
 * A limit is a count of whole images, so only a non-negative integer is
 * usable. Number() alone would read '' and '  ' as 0 — a blank parameter
 * would silently become the unlimited sentinel.
 */
function readLimit(parameter: unknown): number | null {
  if (!parameter || typeof parameter !== 'object') return null;

  const defaultValue = (parameter as { defaultValue?: unknown }).defaultValue;
  if (!defaultValue || typeof defaultValue !== 'object') return null;

  const raw = (defaultValue as { value?: unknown }).value;
  if (typeof raw !== 'string' || raw.trim() === '') return null;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

/**
 * The limits the template asks for, falling back per key so a typo in one
 * parameter cannot take the other down with it.
 */
export function limitsFromTemplate(parameters: TemplateParameters): TierLimits {
  const free = readLimit(parameters[RC_FREE_TIER_RECEIPT_IMAGE_LIMIT]);
  const premium = readLimit(parameters[RC_PREMIUM_RECEIPT_IMAGE_LIMIT]);

  return {
    free: free !== null && free > 0 ? free : FALLBACK_FREE_LIMIT,
    premium: premium ?? FALLBACK_PREMIUM_LIMIT,
  };
}

/**
 * The limit that applies to one account's tier.
 *
 * The tier arrives as `subscription.tier` off an arbitrary Firestore
 * document, so it is typed unknown: anything that is not exactly 'premium'
 * gets the free limit. That is the safe direction — an absent subscription
 * record already means the free tier, and a tier this function cannot read
 * must not hand out the paid allowance.
 */
export function limitForTier(tier: unknown, limits: TierLimits): number {
  return tier === 'premium' ? limits.premium : limits.free;
}

/**
 * What a recount needs of the account's profile: whether it is there, and a
 * way to read one field of it. Declared structurally, as TemplateParameters
 * is, so the module keeps its no-import property; the Admin SDK's document
 * snapshot is assignable to it.
 */
export interface ProfileAtRecount {
  exists: boolean;
  get(fieldPath: string): unknown;
}

/** The count and the limit the quota document is to hold, or null for no document. */
export type QuotaAfterRecount = { count: number; limit: number } | null;

/**
 * What the quota document holds after a recount.
 *
 * A count is kept for as long as any object stands under the prefix, whether
 * or not the account has a profile. The rules let every upload through while
 * the document is missing, so removing it for a missing profile left an
 * account that never created one, or deleted it, uncounted. Such an account
 * is held to the free limit and nothing is read off its profile: there is
 * none. Where there is one, TIER_FIELD_PATH is the only field read.
 *
 * The count follows the objects and not the sign-in: a deleted sign-in's
 * token is honoured for the rest of its hour, so "the account is gone" is
 * nothing to decide on.
 *
 * The document goes only when the profile is missing and nothing is left to
 * count: an erased account whose receipts have been swept. A profile with
 * nothing left keeps a document reading zero.
 */
export function quotaAfterRecount(
  profile: ProfileAtRecount,
  objectCount: number,
  limits: TierLimits
): QuotaAfterRecount {
  if (!profile.exists) {
    return objectCount > 0 ? { count: objectCount, limit: limits.free } : null;
  }
  return { count: objectCount, limit: limitForTier(profile.get(TIER_FIELD_PATH), limits) };
}
