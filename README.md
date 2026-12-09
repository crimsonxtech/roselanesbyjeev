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
