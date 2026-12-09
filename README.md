# Roselanes Contact — Tailwind + shadcn + Radix v2

Run:
1. npm install
2. npm run dev
3. Open http://localhost:3000

## Client galleries

Set `GALLERY_ADMIN_EMAILS` to the dashboard accounts that can publish. The Gallery tab
uses the `pixora` bucket by default. To use another client gallery bucket, set
`PIXORA_R2_BUCKET_NAME` and make sure the gallery CDN points to that bucket. The
existing server-side R2 credentials need read and write access to the bucket. It must allow
`PUT` with the `Content-Type` header and `GET` from the site origin in its R2 CORS policy.

In **Dashboard → Gallery → Create Project**, enter a project name and add named albums.
Choose each album's images separately, then upload and publish. Keep the dashboard open
until publishing finishes. Published projects use the existing Pixora route and anyone
with the link can view the gallery and download originals.

The manifest is written to `<Pixora prefix>/<project>/temp.json` by default. Each album
has an `original/`, `thumb/`, and `display/` folder under the project. The first photo
of the first album is the project cover.

## Email on Vercel

Set the server-only `RESEND_API_KEY` in each Vercel environment that should send
contact or quotation emails. Branch previews use the Preview environment.
The site can build without a Resend key. Email requests return an error until
a key is configured and a new deployment is created.
