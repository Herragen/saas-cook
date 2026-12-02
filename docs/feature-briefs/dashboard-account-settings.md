# Dashboard and account settings

The notification bell uses the current organization route and the signed-in recipient’s scoped feed. Opening it leaves unread items unread until the recipient explicitly marks them read.

Organization owners and administrators can change the display name in the Organization identity tab of organization settings. The organization ID, slug, policy and seat configuration carry through the rename. The tenant audit and outbox record the change and retain its retry receipt. New organizations admit the founding owner into a billable seat. The server variable `DEFAULT_SEAT_CAPACITY` sets the initial limit for newly created organizations and defaults to one. Configured capacity is preserved, including commercial capacity and explicitly sized fixtures.

Account Sessions offers current-session sign-out and all-session revocation through the existing identity adapter. Both return the current browser to localized sign-in. Organization policy and privacy prompts reuse existing authenticator, recovery-code and passkey ceremonies. Privacy also supports the current password for sessions without MFA assurance, or the existing email sign-in confirmation. The password check updates only the current session under the identity fence. Verification leaves organization policy changes and destructive deletion confirmation pending on the original page. Authenticator enrollment opens the identity dialog before generating setup details. A password entered in the dialog also satisfies the provider’s current-password check, and a fresh verified passkey satisfies enrollment without a password.

Account credential changes and organization settings use the dialog when the server requires recent authentication. A valid authenticated session can open the Sessions tab, view its account's session inventory, and sign out the current session or all sessions.

The session inventory returns only IDs and sign-in and expiration times. The current signed cookie authenticates session commands. The server resolves individual revocations by session ID within the authenticated account and revokes the account's sessions directly for all-session sign-out.

Passkey confirmation replaces the current session. The new session and revocation of the previous session commit together under the exclusive user lifecycle fence before the browser receives the replacement cookie.

Organization identity also stores a branding palette with primary, secondary, and accent colors. Owners and administrators edit the palette under the current organization manage permission. All three fields require six-digit hex colors and are saved together. Existing organizations start with an unset palette. The palette is available in the managed organization snapshot for use by future branding surfaces. A version check prevents overwriting a newer palette, and an identical command retry keeps the original result.

The Members menu directs owners and administrators to transfer ownership before changing an owner’s membership. The organization membership command rejects direct changes to owner memberships and direct assignment of the owner role. The dedicated transfer flow applies the outgoing role when the recipient accepts.
