-- Multiple unregistered rows may have NULL. Never silently reassign an existing client.
CREATE UNIQUE INDEX "MobileAccess_oauthClientId_key" ON "MobileAccess"("oauthClientId");
