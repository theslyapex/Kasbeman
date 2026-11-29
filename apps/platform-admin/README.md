# Kasbeman Platform Admin

The platform control plane is separate from tenant-facing business administration.

## Tax legal registry

The central tax-law editorial console is available at:

- `/platform-admin/tax-legal`

Access is controlled by the server-managed Supabase Auth `app_metadata.platform_tax_admin=true` claim. A business owner/admin role does not grant platform tax-administration privileges.

The console supports:

1. Registering an official primary source.
2. Creating a legal document with a canonical identifier and official dates.
3. Creating immutable, validity-dated source versions with SHA-256 checksums.
4. Adding the verbatim official provisions to a draft version.
5. Submitting a document for independent review.
6. Requiring a reviewer different from the author.
7. Publishing only a verified version that contains provisions.

All writes go through narrowly scoped SECURITY DEFINER RPCs that check the server-managed claim. Authenticated clients have no direct table-write grants. The existing audit triggers preserve the actor and before/after record data; review decisions are stored separately.

To authorize a central editor, an already trusted operator must set the `platform_tax_admin` boolean in that user's Supabase Auth app_metadata through a server-side administrative channel. Never accept this flag from user-editable metadata, browser input, or a tenant role.

Returned or rejected content is not edited in place. Legal provisions and verified/published versions remain immutable; corrections require a new version and a new review cycle.

No real Iranian legal text is included by this workflow automatically. Each source and text must be checked against the primary issuing authority before publication.
