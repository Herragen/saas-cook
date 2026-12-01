# Dashboard and account settings

The notification bell uses the current organization route and the signed-in recipient’s scoped feed. Opening it leaves unread items unread until the recipient explicitly marks them read.

Organization owners and administrators can change the display name in the Organization identity tab of organization settings. The organization ID, slug, policy and seat configuration carry through the rename. The tenant audit and outbox record the change and retain its retry receipt. New organizations admit the founding owner into a billable seat. The server variable `DEFAULT_SEAT_CAPACITY` sets the initial limit for newly created organizations and defaults to one. Configured capacity is preserved, including commercial capacity and explicitly sized fixtures.

Account Sessions offers current-session sign-out and all-session revocation through the existing identity adapter. Both return the current browser to localized sign-in. Organization policy and privacy prompts reuse existing authenticator, recovery-code and passkey ceremonies. Privacy also supports the current password for sessions without MFA assurance, or the existing email sign-in confirmation. The password check updates only the current session under the identity fence. Verification leaves organization policy changes and destructive deletion confirmation pending on the original page.

Account credential changes and organization settings use the dialog when the server requires recent authentication. Session inventory uses the latest verified authentication on the current session, so completing the challenge can unlock the list in place. Other failures use retry feedback without requesting identity verification.
