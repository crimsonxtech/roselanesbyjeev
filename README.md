# Roselanes Contact — Tailwind + shadcn + Radix v2

Run:
1. npm install
2. npm run dev
3. Open http://localhost:3000

## Client galleries

Set `GALLERY_ADMIN_EMAILS` to the dashboard accounts that can publish. The Gallery tab
uses the `pixora` bucket by default. To use another client gallery bucket, set
`PIXORA_R2_BUCKET_NAME`. Keep the original `NEXT_PUBLIC_PIXORA_R2_BASE_URL` value
as the identifier for existing manifest paths even after disabling the CDN.
Allow browser GET, HEAD and PUT with Content-Type for both production origins
in the gallery bucket CORS policy. Preserve existing upload headers and ETag exposure.

### Rolling out private galleries

1. Back up Neon and apply the additive public GalleryAccess migration using
   `npx prisma migrate deploy --config prisma7.config.ts` with production DIRECT_URL.
   Both studios use the same table, isolated by storage prefix and project ID.
   Keep BETTER_AUTH_SECRET stable. Configure RESEND_API_KEY and verified sender addresses.
2. Block unauthenticated access to the **gallery bucket** via its custom domains,
   r2.dev and any public Workers. Purge cached copies. Keep authenticated S3 access.
   If the bucket is shared, restrict only the gallery prefixes on every public route.
   Do not disable the public portfolio bucket. CORS alone cannot protect files.
3. Open each existing project and set three different PINs in Gallery access.
   Previously public, PIN-free galleries retain read-only link access until configured.
   Existing protected galleries and new projects require setup before viewing.
   Set GALLERY_REQUIRE_PINS=true in Vercel and redeploy to lock any remaining
   unconfigured projects. Existing links, photo objects and manifest paths stay intact.
   Old client-side PINs and local favourites are not imported as trusted selections.
4. Verify with separate browsers. The couple can favourite, hide and restore photos.
   A guest sees all visible photos. Each viewer needs the download PIN for originals.
   My albums uses a one-time email code for private selections. Photographers can
   review selections by name and email. Changing a PIN invalidates its grant.
   Sessions last 24 hours. Signed media links last 60 seconds. Photos already saved
   or cached by third parties cannot be recalled. A visible cover remains public
   for link previews unless the original manifest disables previews.
5. In the editor, add or rename tabs within an album. Select a tab before uploading.
   Open a photo preview to move it between tabs. Deleting a tab lets you keep its photos in All or delete them from that album.

The gallery uses the existing R2 credentials unless you set both
`PIXORA_R2_ACCESS_KEY_ID` and `PIXORA_R2_SECRET_ACCESS_KEY`. If the existing token only
covers the portfolio bucket, create a separate Cloudflare R2 token with Object Read &
Write access to `pixora` and add its S3 credentials as those two server-only variables.
Set `PIXORA_R2_ACCOUNT_ID` as well if that bucket is in another Cloudflare account.

In **Dashboard → Gallery → Create Project**, enter a project name and add named albums.
Choose each album's images separately, then upload and publish. Keep the dashboard open
until publishing finishes. Set the couple, guest and download PINs in the editor before sharing the link.

The manifest is written to `<Pixora prefix>/<project>/temp.json` by default. Each album
has an `original/`, `thumb/`, and `display/` folder under the project. The first photo
of the first album is the project cover.

Published projects are discovered from the gallery prefix in R2. Open a project
in **Dashboard → Gallery** to edit its display name, albums, and photos. Drag
the photo handles and click **Save photo order**. Renaming keeps existing share
links.

### Gallery design and recovery

Open **Client galleries → Published projects → Gallery design** to choose a template,
palette, heading font, title size, cover, photo layout, spacing, album crop and corners.
**Preview design** uses the real gallery in a separate admin tab. **Save design** writes
only that project’s manifest. Choose **Studio default** and save to return to the original look.

After deleting a published gallery, album, tab, personal album or photos, click **Undo**
or use **Recently deleted** under Published projects. The five-minute deadline is
stored in Neon in studio-specific rows in the existing public GalleryAccess table.
Closing the browser does not reset it. Restore a deleted parent before restoring its contents.
A deleted gallery stops issuing new media links. Previously signed links may work for up to a minute.

Deploy the repository's `vercel.json` with Vercel Queues and OIDC available. A delayed
`gallery-cleanup` message invokes `/api/gallery-cleanup` after the deadline even with no
open browser. If scheduling fails, deletion stops before changing the manifest.
The worker checks the deadline and current file references before removing unshared media.
Retries can delay physical cleanup. Completed project deletions keep a small URL reservation.
Local development uses a process timer. Opening the recovery list retries expired jobs.
Verify the production queue with a disposable gallery before relying on automatic cleanup.

## Email on Vercel

Set the server-only `RESEND_API_KEY` in each Vercel environment that should send
contact or quotation emails. Branch previews use the Preview environment.
The site can build without a Resend key. Email requests return an error until
a key is configured and a new deployment is created.

## Petal Stories

Both studios use the same Next.js deployment. The public hostname selects the
studio. Develop on `localhost:3000` and `petalstories.localhost:3000`. The
parent dashboard has a studio selector. Each tab keeps its choice in the URL.
Dashboard users have access to both studios, with the existing gallery admin
allowlist still required to publish galleries.

### Deployment

1. Back up PostgreSQL and apply the checked-in migrations with
   `npx prisma migrate deploy --config prisma7.config.ts` using the direct
   connection in `DIRECT_URL`. The migration role needs CREATE on the database.
   The runtime role needs access to both schemas if it differs from the migration
   role. Keep `DATABASE_URL` pointed at the shared database.
2. Keep the existing R2 and Pixora bucket settings. Allow the same browser CORS
   operations from `https://petalstories.roselanesbyjeev.in` as from the parent.
   Ensure the existing tokens and CDN rules cover the sibling `petalstories/`
   prefix in each bucket. Leave `R2_BASE_PATH` and `NEXT_PUBLIC_PIXORA_PREFIX`
   set to the parent paths. No existing objects need moving.
3. Add `petalstories.roselanesbyjeev.in` as a domain of the same hosting project,
   create the DNS record supplied by the host and check TLS. Preserve the
   original Host header and keep any external page cache separated by hostname.
4. Both brands use the same Resend key, contact sender and studio inbox by
   default. Set `PETAL_FROM_EMAIL` only after verifying the alternate sender.
   The optional favorites endpoint must target the child prefix, otherwise
   favorites are stored locally in the visitor's browser.
5. Select Petal Stories in the dashboard to add photography, testimonials and
   copy. The initial images are illustrations. Zero-valued hero statistics
   display their labels only.

Studio data lives in the original public schema and a separate petalstories
schema. Authentication stays in public. When changing studio tables, include
the corresponding DDL for petalstories in the migration. Quote enums use
domains over the parent types. Run `node --test scripts/studios.test.cjs`
for offline checks of routing, R2 paths, defaults and email branding.
