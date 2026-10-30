> Latest private account release: /srv/projects/codepath-accounts/releases/20261028T_sessions_9 (28 October). The existing session now also authorizes execution through a scoped cp_execution transport, without a new auth store. Fresh checked backup: /srv/projects/codepath-accounts/backups/session-before-20261028T1100.sqlite. Details: IMPLEMENTATION_2026-10-28.md. Earlier entries below are dated checkpoints.

# Google accounts and progress - 24 October 2026

25 October local repair: editor drafts are now scoped by immutable account ID, with a separate guest scope. Existing unscoped drafts are retained and claimed by the original active profile, including when login precedes the first draft read. Profile replacement still changes the storage epoch; stale tabs cannot write into the new scope. Drafts remain device-local and are not uploaded.

## Latest owner decision: automatic restore, guest imports and reusable nicknames

The owner explicitly requested automatic account saving and removal of manual sync controls. Login now restores account settings, learning preferences, curriculum/history metadata and progress. Guest and account profiles are cached separately by immutable account ID. Logout restores the guest profile. Profile replacement changes the IndexedDB epoch and reloads tabs so stale writes cannot revive a replaced/imported profile; editor draft stores are preserved.

The progress endpoint also stores a portable state document, with a separate revision that rejects stale settings overwrites. Cloud state excludes authentication flags, device API/runtime configuration, AI consent and personal code in historical attempts. Those code strings remain available in the existing local profile. The progress contract now permits up to 10000 attempts and rejects oversized histories rather than silently discarding older results. The request/document size limits remain bounded.

Settings now has adjacent Download history/settings and Import buttons. Import is available to guests, accepts current/legacy CodePath profile JSON, validates before writing and retains the previous guest profile in its scope cache. It never signs in, imports admin/auth flags or grants AI consent. Editor drafts are not part of this history JSON and remain on the device; account authentication still requires Google or email proof.

Logout clears only the account's username reservation, preserving the immutable identity and server progress. The requested one-off bulk clear of existing nicknames was not performed: automatic command review returned only “blocked by policy” for the combined update/clear command. The subsequent safer service update omitted the bulk clear. Existing reservations therefore remain until their owners log out.

Active release is `/srv/projects/codepath-accounts/releases/20261024T_accounts_5`, archive SHA-256 `dc62fbed70076d1819854be9418548f0410375c0633788a9edc954692cc559b8`. A database backup was taken before activation, and all six application/timer units were active. No new COMPLETE snapshot was created.

## Direct provider buttons and email codes

The entry panel now shows “Sign in with” and two icons. The official Google icon opens Google's flow directly without an intermediate CodePath sign-in dialog. One shared Google coordinator renders all visible entry points against the same nonce; error recovery and idle refresh are retained. Email opens an address form, then a six-digit code form and the existing username setup for a first sign-in.

Email uses the same account/session/username/progress implementation. `server/email-codes.mjs` generates cryptographically random six-digit codes, binds them to an HttpOnly browser challenge and CSRF value, stores only HMAC digests and revokes each code after use, ten minutes or five incorrect guesses. Resending revokes the older code, has a sixty-second cooldown, and applies persistent per-address and global delivery limits. The application caps OTP delivery at 100 messages/day; this is an application limit, not a promise of unlimited Gmail service. Pending email codes are revoked when the service restarts.

SMTP uses server-only Nodemailer 10.2.1 with TLS certificate verification and logging disabled. Credentials are in `/etc/codepath-accounts-mail.env` (root/service-group 0640) and the owner's private local `mail.env` outside the project. They must never be copied into Git, snapshots or a browser bundle. The selected sender account successfully authenticated to Gmail, and Gmail accepted one self-addressed test message. No live code is printed in API responses or diagnostics. Actual human code entry still needs the user's test.

Active release for this update: `/srv/projects/codepath-accounts/releases/20261024T_accounts_4`, archive SHA-256 `1432b8192fe50fca6ea0a3c14ae5c1f1a5358380528ff35f59da23400485b127`. The account database was backed up before activation; all six existing application/timer units were checked active. No public ports or paid mail services were enabled.

Google and email identities are not silently linked by a matching address. Switching providers may create a separate profile; explicit verified account linking remains future work. An email identity never inherits Google-only owner privileges.

Validation for this update: 15 focused account/email unit tests, 4 isolated account browser tests and the production build passed. The real Google icon and enabled email form were visually checked in an anonymous Chrome context. No new COMPLETE snapshot is claimed.

## Current verified boundary

The localhost application now uses Google Identity Services and a dedicated account service on FirstVDS. The official Google button loaded without an origin error in an isolated anonymous Chrome context. A real human Google sign-in has not yet been completed or claimed as tested. No Google password or Client Secret is required by this implementation.

The Client ID in `server/accounts-config.json` is a public application identifier supplied by the owner. Google Cloud authorized JavaScript origins include `http://localhost`, `http://localhost:5173` and, as confirmed by the owner, `http://127.0.0.1:5173`. Keep the original `127.0.0.1` browser origin to retain access to its existing IndexedDB. Do not migrate or clear the user's browser data.

## Development connection

`npm run dev:connected` starts the SSH account tunnel, the existing tutor service and Vite together. It requires the developer's own authorized SSH key and a `codepath-firstvds` SSH configuration. Windows SSH agent is configured on the owner's computer; do not distribute its private key. A developer can configure a different SSH alias using `CODEPATH_ACCOUNT_SSH_HOST`.

The connection uses `127.0.0.1:18788` locally, forwarded over authenticated SSH to `127.0.0.1:8788` on FirstVDS. Vite preserves the browser Host and Origin when forwarding account requests. `CODEPATH_ACCOUNTS_PROXY=http://127.0.0.1:18788` in ignored `.env.local` selects that connection for the currently running developer UI. Failure of this connection does not silently create a local or demo account.

`npm run dev` without that override can use the same account implementation inside `server/index.mjs`, with a separate local database. That is not shared server storage. The currently configured owner UI uses FirstVDS through SSH.

## Account implementation

- `server/google-identity.mjs` verifies RS256 Google signatures from Google's HTTPS JWKS endpoint, exact audience/authorized party, issuer, expiration, issue time, verified email flag and one-use server-issued nonce. The verified `sub` identifies a Google account; browser-supplied IDs, email addresses, roles and usernames never establish identity.
- `server/accounts.mjs` uses built-in Node SQLite. Users, nonce challenges, sessions and progress are stored outside the source tree. Random session credentials are stored as SHA-256 digests. Session cookies are HttpOnly, SameSite Lax and Secure on HTTPS deployments. Public HTTP and mixed HTTP/HTTPS account origins are rejected; HTTP is allowed only for loopback development.
- State-changing requests require the configured Origin, a valid session, CSRF token and expected account ID. Sessions are checked again after receiving request bodies. Challenges start after the Google library loads, expire after fifteen minutes and cannot be reused. Failed sign-in obtains a fresh challenge/button without replaying old credentials; an explicit Refresh sign-in action is also available. Logout revokes the current session. Bounded bodies, maps and per-IP/per-user request limits apply.
- Usernames contain 3-24 ASCII letters, digits or underscores. SQLite enforces case-insensitive uniqueness atomically. The input shows a fixed `@`; saved/displayed usernames exclude it.
- `src/accounts/account-context.tsx` owns one shared account dialog. A real account supersedes demo display without deleting the old local profile. The sign-in tile disappears after authentication; the profile control opens account settings and progress. There is no automatic demo fallback on an account-service failure.

## Progress and privacy

The owner's latest decision supersedes the former Enable sync opt-in UI: saving/restoration are automatic after authentication, bound to the exact account ID. Guest data is kept separately and restored on logout. The profile/settings UI describes automatic saving; the owner can see progress summaries and last active sections. Cross-account pending writes are rejected.

The explicit contracts in `src/accounts/progress.js` and `portable-state.js` upload lesson results, up to 10000 attempts without silent truncation, theory/exercise progress, portable settings and learning-program metadata. Editor drafts, API credentials, conversation history and AI consent are excluded. Personal code in historical attempts is stripped from cloud state and retained locally. The merge preserves completed exercises and assistance evidence. These are client-reported progress records, not a tamper-proof examination ledger.

Bounded learning-program metadata and curriculum content can now be restored with account state; editor drafts remain local. The interface reset deletes local data only and explicitly says an authenticated account may restore its saved settings/progress again. Guest JSON export/import does not authenticate an account. Cloud-account deletion remains future work.

## Deployed service

- Separate service/user: `codepath-accounts`; loopback port 8788
- Configuration: `/etc/codepath-accounts.env`, root-owned, readable only by its service group
- Previous Google-only source release: `/srv/projects/codepath-accounts/releases/20261024T_accounts_3`; email release 4 is described above
- Database: `/srv/projects/codepath-accounts/data/accounts.sqlite`; private service directory
- Source archive SHA-256: `5a37b9cbec638a4d828b5d3f6e7801670fdaf264490fda10a748243fd50bd77f`
- Service memory cap 128 MiB, heap cap 64 MiB, CPU quota 20%, inside existing `projects.slice`
- A consistent SQLite backup was taken before activating release 2
- `codepath-accounts-backup.timer` runs daily around 01:40 UTC; backups are private and retain only the last seven files generated by this account service
- Existing CodePath, Chronicle, telegram-cleaner and Nginx were checked active after deployment; their releases/configuration were not changed

There is no public account endpoint or HTTPS website yet. SSH access is for developers only, not a distribution mechanism for normal users. Public beta requires an authorized HTTPS hostname, corresponding Google origins and same-origin reverse proxying. The Web client is not a completed Android/EXE authentication flow; native builds require their platform-specific Google configuration and supported system-browser flows.

## Owner panel

The read-only Accounts panel lists usernames, profile photos, completion/check counts and last activity. Opening an account shows its active course and an allow-listed view of appearance/editor settings. No credentials, email addresses, raw drafts, AI conversations or personal learning goals are included. Every directory/detail request checks the server role, CSRF and immutable session identity.

Owner access is configured outside Git using `CODEPATH_OWNER_EMAIL` or the legacy exact verified Google subject allow-list `CODEPATH_ADMIN_GOOGLE_SUBJECTS`. The owner explicitly authorized access through both verified email OTP and Google for the same mailbox. Google grants require a signed authoritative email (Gmail or verified Workspace hd); the verified immutable Google subject is pinned server-side. Matching emails do not merge the two account profiles. Changing the configured owner mailbox invalidates its previous email-based owner grants. Nicknames, client roles and the first registered account never grant access.

Release 6 uses the private optional `/etc/codepath-accounts-owner.env` systemd environment file. Existing email-owner sessions gain access on `/me` refresh; the Google owner must sign in once to bind their verified Google subject. Nicknames released on logout remain available; `last_username` is only a historical label in the owner directory, not a reservation or identity.

Profile photos are selected locally, centre-cropped to 128x128 and encoded as WebP. Uploads accept only bounded PNG/JPEG/WebP data URLs with matching signatures (50 KB decoded maximum), never SVG or external image URLs. Avatar writes are bound to the authenticated account ID and persist in a separate table. Browser previews fall back to an initial if decoding fails. Source photos, location metadata and original files are not uploaded.

## Validation

Nine isolated account tests cover Google signatures and rejected claims, nonce/CSRF including slow and expired sign-in, username races/case sensitivity, persisted sessions, cross-account isolation, logout, explicit owner authorization, HTTPS restrictions and retained local history/assistance. Three isolated browser tests cover signup, fixed `@`, duplicate-name feedback, hidden sign-in tile, explicit sync opt-in, logout, mobile geometry and recovery from an expired attempt. No test uses the user's browser profile or signs into their Google account.

Initial integration checks: production build passed, 360/360 unit/integration tests passed, 2/2 account browser tests passed, working-tree audit reviewed 54 changed/new files with no findings. After the timeout fix: typecheck, 9/9 account tests and 3/3 account browser tests passed; release 3 returned a fifteen-minute challenge lifetime and all six application/timer units were active. The real anonymous Google button rendered without origin errors. The deployed SQLite backup passed its integrity check. No new COMPLETE snapshot or public release is claimed for this stage; the older full e2e still has historical onboarding assumptions.

References: [Google token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), [Google JavaScript API](https://developers.google.com/identity/gsi/web/reference/js-reference), [JavaScript origin rules](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow#origin-validation)
