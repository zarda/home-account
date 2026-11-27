/** The audience the emulator checks on a custom token. */
const IDENTITY_TOOLKIT_AUDIENCE =
  'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

/** The issuer the Admin SDK names on a custom token it mints for the emulator. */
const EMULATOR_SERVICE_ACCOUNT = 'firebase-auth-emulator@example.com';

/** JWT segments are base64url without padding: plain btoa is not enough. */
function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * An unsigned JWT naming `uid`, for `signInWithCustomToken` against the auth
 * emulator. Valid for an hour from the moment it is built.
 */
export function emulatorCustomToken(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    base64url({ alg: 'none', typ: 'JWT' }),
    base64url({
      iss: EMULATOR_SERVICE_ACCOUNT,
      sub: EMULATOR_SERVICE_ACCOUNT,
      aud: IDENTITY_TOOLKIT_AUDIENCE,
      iat: now,
      exp: now + 3600,
      uid
    }),
    ''
  ].join('.');
}
