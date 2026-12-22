const { test } = require("node:test");
const assert = require("node:assert/strict");
const root = require("path").resolve(__dirname, "..");
const load = require("jiti").createJiti(__filename, { alias: { "@": root } });
Object.assign(process.env, {
  PIXORA_R2_ACCOUNT_ID: "offline",
  PIXORA_R2_ACCESS_KEY_ID: "mock",
  PIXORA_R2_SECRET_ACCESS_KEY: "mock",
});
const { galleryStorage, storagePrefix } = load("@/lib/gallery-project-r2.ts");
const { withStudio } = load("@/lib/studio-server.ts");
const { editGallery } = load("@/lib/gallery-admin-r2.ts");

test("tab operations preserve files and orders in both studios", async (t) => {
  let g,
    revision = 1;
  t.mock.method(galleryStorage(), "send", async (cmd) => {
    if (cmd.constructor.name === "GetObjectCommand")
      return { ETag: String(revision), Body: { transformToString: async () => JSON.stringify(g) } };
    assert.equal(cmd.constructor.name, "PutObjectCommand");
    assert.equal(cmd.input.IfMatch, String(revision));
    g = JSON.parse(cmd.input.Body);
    return { ETag: String(++revision) };
  });
  for (const petal of [false, true]) {
    g = {
      projectName: "Example",
      coverImage: "cover",
      albums: [{ id: "event", sections: [{ name: "A", photos: [{ display: "cover" }] }] }],
    };
    const edit = (action, options = {}) =>
      withStudio(petal, () =>
        editGallery("example", { revision: String(revision), album: "event", section: 0, action, ...options }),
      );
    await edit("add-tab", { name: "B" });
    await assert.rejects(edit("delete-tab"));
    await edit("move-photo", { index: 0, target: 1 });
    await edit("move-tab", { target: 1 });
    await edit("rename-tab", { name: "C" });
    await edit("delete-tab", { section: 1 });
    assert.deepEqual(g.albums[0].sections, [{ name: "C", photos: [{ display: "cover" }] }]);
    assert.equal(g.coverImage, "cover");
  }
});

test(
  "PIN rotation, private selections, OTP and direct media checks across studios",
  { skip: !process.env.PIXORA_TEST_DATABASE_URL },
  async (t) => {
    process.env.DATABASE_URL = process.env.PIXORA_TEST_DATABASE_URL;
    process.env.BETTER_AUTH_SECRET = require("crypto").randomUUID();
    process.env.RESEND_API_KEY = "offline";
    const { accessRequest } = load("@/lib/gallery-access.ts");
    const { prisma } = load("@/lib/prisma.ts");
    const slug = "test-" + require("crypto").randomUUID();
    let code;
    t.mock.method(global, "fetch", async (url, options) => {
      assert.match(String(url), /api.resend.com/);
      code = JSON.parse(options.body).text.match(/\d{6}/)[0];
      return Response.json({ id: "mock" });
    });
    t.mock.method(galleryStorage(), "send", async (cmd) => {
      assert.equal(cmd.constructor.name, "GetObjectCommand");
      const base = "https://cdn.roselanesbyjeev.in/" + storagePrefix(slug);
      const photos = [1, 2].map((i) => ({
        display: base + i + ".webp",
        original: base + i + ".jpg",
        thumb: base + i + "t.webp",
      }));
      return {
        ETag: "1",
        Metadata: { access: "pins" },
        Body: {
          transformToString: async () =>
            JSON.stringify({
              pin: 1234,
              projectName: "Example",
              coverImage: photos[0].display,
              albums: [{ id: "a", name: "A", sections: [{ name: "tab", photos }] }],
            }),
        },
      };
    });
    for (const petal of [false, true])
      await withStudio(petal, async () => {
        const key = storagePrefix(slug) + "legacy";
        t.after(async () => {
          await prisma.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${key}`;
        });
        const call = (cookie = "", body, query = "", admin = false) =>
          accessRequest(
            new Request("https://example.org/api/galleries/" + slug + query, {
              headers: { cookie, "content-type": "application/json" },
              ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
            }),
            slug,
            admin,
          );
        const grant = async (cookie, body) => {
          const res = await call(cookie, body);
          assert.equal(res.status, 200, await res.text());
          return res.headers.get("set-cookie").split(";")[0];
        };
        const pins = { action: "pins", guest: "1111", couple: "2222", download: "3333" };
        assert.equal((await call()).status, 403);
        assert.equal((await call("", { ...pins, guest: pins.couple }, "", true)).status, 400);
        assert.equal((await call("", pins, "", true)).status, 200);
        assert.equal((await call("", { action: "login", pin: "1234" })).status, 400);
        assert.equal((await call()).status, 401);
        const guest = await grant("", { action: "login", pin: pins.guest });
        const couple = await grant("", { action: "login", pin: pins.couple });
        const data = await (await call(guest)).json();
        assert.ok(!JSON.stringify(data).includes("cdn.roselanes"));
        assert.equal(data.gallery.pin, undefined);
        assert.equal((await (await call(guest, null, "?since=" + data.revision)).json()).gallery, undefined);
        assert.equal((await call(guest, { action: "create", name: "No verification", ids: [] })).status, 403);
        const [first, second] = data.gallery.albums[0].sections[0].photos;
        const ids = [first.id];
        const original = "?kind=original&photo=" + first.id;
        assert.equal((await call(guest, null, original)).status, 403);
        const downloader = await grant(guest, { action: "download", pin: pins.download });
        assert.equal((await call(downloader, null, original)).status, 307);
        const verify = async (cookie) => {
          const email = "user@example.org";
          assert.equal((await call(cookie, { action: "send", email })).status, 200);
          return grant(cookie, { action: "verify", code });
        };
        const owner = await verify(guest);
        assert.equal((await call(owner, { action: "verify", code })).status, 400);
        assert.equal((await call(owner, { action: "create", name: "Mine", ids })).status, 200);
        assert.equal((await (await call(guest)).json()).albums.length, 0);
        const other = await verify(await grant("", { action: "login", pin: pins.guest }));
        assert.deepEqual((await (await call(other)).json()).albums[0].photos, ids);
        for (const action of ["hidden", "favorites"]) {
          assert.equal((await call(guest, { action, ids, add: true })).status, 403);
          assert.equal((await call(couple, { action, ids, add: true })).status, 200);
        }
        assert.equal((await call(downloader, null, original)).status, 404);
        for (const kind of ["thumb", "display"])
          assert.equal((await call(guest, null, "?kind=" + kind + "&photo=" + first.id)).status, 404);
        assert.equal((await call(couple, null, "?kind=display&photo=" + first.id)).status, 307);
        const filtered = await (await call(owner)).json();
        assert.deepEqual(filtered.albums[0].photos, []);
        assert.equal(filtered.gallery.coverImage, second.display);
        assert.ok(!JSON.stringify(filtered).includes(first.id));
        assert.deepEqual((await (await call(couple)).json()).favorites, ids);
        assert.equal((await (await call("", null, "", true)).json()).albums[0].email, "user@example.org");
        await call(couple, { action: "hidden", ids, add: false });
        await call("", { action: "pins", download: "4444" }, "", true);
        assert.equal((await call(downloader, null, original)).status, 403);
        await call("", { action: "pins", guest: "5555" }, "", true);
        assert.equal((await call(guest)).status, 401);
        assert.equal((await call(couple)).status, 200);
      });
  },
);
