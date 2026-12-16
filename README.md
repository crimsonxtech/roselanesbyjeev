# Roselanes Contact — Tailwind + shadcn + Radix v2

Run:
1. npm install
2. npm run dev
3. Open http://localhost:3000

## Client galleries

Set `GALLERY_ADMIN_EMAILS` to the dashboard accounts that can publish. The Gallery tab
uses the `pixora` bucket by default. To use another client gallery bucket, set
`PIXORA_R2_BUCKET_NAME` and make sure the gallery CDN points to that bucket. The
gallery CDN must allow the site origin to read gallery files. The R2 bucket must also
allow browser `PUT` requests with the `Content-Type` header.

The gallery uses the existing R2 credentials unless you set both
`PIXORA_R2_ACCESS_KEY_ID` and `PIXORA_R2_SECRET_ACCESS_KEY`. If the existing token only
covers the portfolio bucket, create a separate Cloudflare R2 token with Object Read &
Write access to `pixora` and add its S3 credentials as those two server-only variables.
Set `PIXORA_R2_ACCOUNT_ID` as well if that bucket is in another Cloudflare account.

In **Dashboard → Gallery → Create Project**, enter a project name and add named albums.
Choose each album's images separately, then upload and publish. Keep the dashboard open
until publishing finishes. Published projects use the existing Pixora route and anyone
with the link can view the gallery and download originals.

The manifest is written to `<Pixora prefix>/<project>/temp.json` by default. Each album
has an `original/`, `thumb/`, and `display/` folder under the project. The first photo
of the first album is the project cover.

Published projects are discovered from the gallery prefix in R2. Open a project
in **Dashboard → Gallery** to edit its display name, albums, and photos. Drag
the photo handles and click **Save photo order**. Renaming keeps existing share
links. Deleting an album or photo removes its unused media from the gallery
bucket. Deleting a project clears its folder and leaves a small deletion marker
at the manifest key so the old client URL stays closed.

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
5. Replace `public/petalstories/logo.svg` and `icon.svg` with final artwork.
   Select Petal Stories in the dashboard to add photography, testimonials and
   copy. The initial images are illustrations. Zero-valued hero statistics
   display their labels only.

Studio data lives in the original public schema and a separate petalstories
schema. Authentication stays in public. When changing studio tables, include
the corresponding DDL for petalstories in the migration. Quote enums use
domains over the parent types. Run `node --test scripts/studios.test.cjs`
for offline checks of routing, R2 paths, defaults and email branding.
