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
  t.mock.method(load("@/lib/gallery-recovery.ts").recoveryStore,"stage",async details=>({...details,id:require("crypto").randomUUID()}));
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
    const { accessRequest, initializeGalleryPins } = load("@/lib/gallery-access.ts");
    const { prisma } = load("@/lib/prisma.ts");
    const slug = "test-" + require("crypto").randomUUID();
    let code;
    let watermark;
    const sharp = require("sharp");
    const originalBytes = await sharp({ create: { width: 300, height: 200, channels: 3, background: "black" } })
      .withExif({ IFD2: { DateTimeOriginal: "2022:06:21 13:15:59", OffsetTimeOriginal: "+05:30" } })
      .jpeg()
      .toBuffer();
    const logo = await sharp({ create: { width: 80, height: 40, channels: 4, background: "red" } })
      .png()
      .toBuffer();
    const pages = new Map();
    t.mock.method(global, "fetch", async (url, options) => {
      assert.match(String(url), /api.resend.com/);
      assert.match(JSON.parse(options.body).from, /<noreply@roselanesbyjeev\.in>$/);
      code = JSON.parse(options.body).text.match(/\d{6}/)[0];
      return Response.json({ id: "mock" });
    });
    t.mock.method(galleryStorage(), "send", async (cmd) => {
      if (cmd.constructor.name === "HeadObjectCommand") return { ETag: watermark ? "2" : "1" };
      if (cmd.constructor.name === "ListObjectsV2Command") {
        const prefix = storagePrefix(slug);
        pages.set(prefix, (pages.get(prefix) || 0) + 1);
        const file = (name, date) => ({ Key: prefix + name, Size: 123, LastModified: new Date(date) });
        return cmd.input.ContinuationToken
          ? { Contents: [file("2.jpg", "2021-01-01")] }
          : {
              Contents: [
                file("1.jpg", "2022-01-01"),
                file("1t.webp", "2019-01-01"),
                file("other.jpg", "2018-01-01"),
              ],
              NextContinuationToken: "second",
            };
      }
      assert.equal(cmd.constructor.name, "GetObjectCommand");
      if (cmd.input.Key.endsWith(".jpg")) return { Body: { transformToByteArray: async () => originalBytes } };
      const base = "https://cdn.roselanesbyjeev.in/" + storagePrefix(slug);
      const photos = [1, 2].map((i) => ({
        display: base + i + ".webp",
        original: base + i + ".jpg",
        thumb: base + i + "t.webp",
      }));
      return {
        ETag: watermark ? "2" : "1",
        Metadata: { access: "pins" },
        Body: {
          transformToString: async () =>
            JSON.stringify({
              watermark,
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
          await prisma.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${key} OR project=${"capture:" + key}`;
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
        const pins = { action: "pins", guest: "1111", client: "2222", download: "3333" };
        for (const client of ["123", "12345", "123456"]) assert.equal((await call("", {...pins,client}, "", true)).status,400);
        assert.equal((await call()).status, 403);
        assert.equal((await call("", { ...pins, guest: pins.client }, "", true)).status, 400);
        assert.equal((await call("", pins, "", true)).status, 200);
        assert.equal((await call("", { action: "login", pin: "1234" })).status, 400);
        assert.equal((await call()).status, 401);
        assert.equal((await call("", { action: "login", pin: "22 22" })).status, 400);
        const guest = await grant("", { action: "login", pin: "  " + pins.guest });
        const client = await grant("", { action: "login", pin: pins.client + " " });
        const reveal = { action: "reveal", role: "client" };
        assert.equal((await (await call("", reveal, "", true)).json()).pin, pins.client);
        assert.notEqual((await call(client, reveal)).status, 200);
        const [row] = await prisma.$queryRaw`SELECT state FROM public."GalleryAccess" WHERE project=${key}`;
        delete row.state.encrypted;
        for (const map of [row.state.pins, row.state.versions]) {
          map.couple = map.client;
          delete map.client;
        }
        await prisma.$executeRaw`UPDATE public."GalleryAccess" SET state=${JSON.stringify(row.state)}::jsonb WHERE project=${key}`;
        assert.equal((await call("", reveal, "", true)).status, 400);
        assert.equal((await call(client)).status, 200);
        await grant("", { action: "login", pin: pins.client });
        assert.equal((await call("", pins, "", true)).status, 200);
        const data = await (await call(guest)).json();
        assert.ok(!JSON.stringify(data).includes("cdn.roselanes"));
        assert.equal(data.gallery.pin, undefined);
        assert.equal(data.createdAt, "2021-01-01T00:00:00.000Z");
        assert.equal((await (await call("", null, "", true)).json()).createdAt, data.createdAt);
        assert.equal(pages.get(storagePrefix(slug)), 2);
        assert.equal((await (await call(guest, null, "?since=" + data.revision)).json()).gallery, undefined);
        assert.equal((await call(guest, { action: "create", name: "No verification", ids: [] })).status, 403);
        const [first, second] = data.gallery.albums[0].sections[0].photos;
        const ids = [first.id];
        const original = "?kind=original&photo=" + first.id;
        assert.equal((await call(guest, null, original)).status, 403);
        const downloader = await grant(guest, { action: "download", pin: " " + pins.download + " " });
        assert.equal((await call(downloader, null, original)).status, 307);
        watermark = {
          enabled: true,
          logo: "data:image/png;base64," + logo.toString("base64"),
          ratio: 2,
          x: 50,
          y: 50,
          size: 40,
          opacity: 50,
          padding: 3,
        };
        assert.equal((await call(guest, null, original)).status, 403);
        const stamped = await call(downloader, null, original);
        assert.equal(stamped.status, 200);
        assert.equal(stamped.headers.get("location"), null);
        const copy = sharp(Buffer.from(await stamped.arrayBuffer()));
        assert.equal((await copy.metadata()).width, 300);
        const pixel = await copy.extract({ left: 150, top: 100, width: 1, height: 1 }).raw().toBuffer();
        assert.ok(Math.abs(pixel[0] - 127) < 4 && pixel[1] < 4);
        watermark = undefined;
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
          assert.equal((await call(client, { action, ids, add: true })).status, 200);
        }
        assert.equal((await call(downloader, null, original)).status, 404);
        for (const kind of ["thumb", "display"])
          assert.equal((await call(guest, null, "?kind=" + kind + "&photo=" + first.id)).status, 404);
        assert.equal((await call(client, null, "?kind=display&photo=" + first.id)).status, 307);
        const filtered = await (await call(owner)).json();
        assert.deepEqual(filtered.albums[0].photos, []);
        assert.equal(filtered.gallery.coverImage, second.display);
        assert.ok(!JSON.stringify(filtered).includes(first.id));
        assert.deepEqual((await (await call(client)).json()).favorites, ids);
        assert.equal((await (await call("", null, "", true)).json()).albums[0].email, "user@example.org");
        const admin = async (body) => call("", body, "", true);
        assert.equal((await admin({ action: "visibility", visibility: "public" })).status, 200);
        const open = await (await call(client)).json();
        assert.equal(open.isClient, false);
        assert.equal(open.publicAccess, true);
        assert.equal(open.download, true);
        assert.deepEqual(open.favorites, []);
        assert.equal((await call("", null, original)).status, 404);
        assert.equal((await call("", null, "?kind=original&photo=" + second.id)).status, 307);
        assert.equal((await admin({ action: "visibility", visibility: "private" })).status, 200);
        assert.equal((await call()).status, 401);
        assert.deepEqual((await (await call(client)).json()).favorites, ids);
        const guestPreview = await (await call("", null, "?preview=guest", true)).json();
        assert.equal(guestPreview.gallery.albums[0].photoCount, 1);
        assert.equal((await call("", null, "?preview=client")).status, 401);
        const personal = filtered.albums[0].id;
        assert.equal((await call(owner, { action: "delete-selection", album: personal })).status, 400);
        const deletion=await admin({ action: "delete-selection", album: personal });
        assert.equal(deletion.status,200);
        const {undo}=await deletion.json();
        assert.equal((await (await call(owner)).json()).albums.length, 0);
        await load("@/lib/gallery-recovery.ts").restoreRecovery(undo.id);
        assert.equal((await (await call(owner)).json()).albums[0].id,personal);
        assert.equal((await admin({ action: "expiry", expiresAt: "2020-01-01T00:00:00Z" })).status, 200);
        assert.equal((await call(client)).status, 410);
        assert.equal((await call(guest, null, "?kind=display&photo=" + second.id)).status, 410);
        assert.equal((await call("", { action: "login", pin: pins.guest })).status, 410);
        assert.equal((await call("", null, "?preview=client", true)).status, 200);
        await admin({ action: "expiry", expiresAt: "2099-01-01T00:00:00Z" });
        const renewed = await (await call(client)).json();
        assert.ok(renewed.renewedAt);
        assert.equal(renewed.createdAt, data.createdAt);
        assert.equal(pages.get(storagePrefix(slug)), 2);
        assert.deepEqual(renewed.favorites, ids);
        assert.deepEqual(renewed.hidden, ids);
        const earlier="2090-02-01T12:00:00.000Z";
        assert.equal((await admin({action:"expiry",expiresAt:earlier})).status,200);
        assert.equal((await admin({action:"pause-expiry"})).status,200);
        const paused=await (await call(client)).json();
        assert.ok(paused.remainingMs>0);
        assert.equal(paused.expiresAt,undefined);
        assert.equal((await admin({action:"pause-expiry"})).status,409);
        assert.equal((await admin({action:"resume-expiry"})).status,200);
        const resumed=await (await call(client)).json();
        assert.ok(Date.parse(resumed.expiresAt)>=Date.parse(earlier));
        assert.equal(resumed.remainingMs,undefined);
        assert.equal((await admin({action:"resume-expiry"})).status,409);
        await admin({ action: "expiry", expiresAt: null });
        assert.equal((await (await call(client)).json()).expiresAt, undefined);
        await call(client, { action: "hidden", ids, add: false });
        await call("", { action: "pins", download: "4444" }, "", true);
        assert.equal((await call(downloader, null, original)).status, 403);
        await call("", { action: "pins", guest: "5555" }, "", true);
        assert.equal((await call(guest)).status, 401);
        assert.equal((await call(client)).status, 200);
        const readPins = () =>
          Promise.all(
            ["client", "guest", "download"].map(
              async (role) => (await (await admin({ action: "reveal", role })).json()).pin,
            ),
          );
        await initializeGalleryPins(slug, "legacy");
        assert.deepEqual(await readPins(), ["2222", "5555", "4444"]);
        assert.equal((await admin({ action: "regenerate-pins" })).status, 200);
        const updated = await readPins();
        assert.equal(new Set(updated).size, 3);
        assert.ok(updated.every((pin) => /^\d{4}$/.test(pin)));
        assert.equal((await call(client)).status, 401);
        const logged = await grant("", { action: "login", pin: updated[0] });
        assert.deepEqual((await (await call(logged)).json()).favorites, ids);
        const scan = { action: "capture-dates", indices: [0, 1], revision: "1" };
        for (let i = 0; i < 2; i++)
          assert.deepEqual((await (await admin(scan)).json()).dates, Array(2).fill("2022-06-21T07:45:59.000Z"));
        await prisma.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${key}`;
        await initializeGalleryPins(slug, "legacy");
        const generated = await readPins();
        assert.equal(new Set(generated).size, 3);
        assert.ok(generated.every((pin) => /^\d{4}$/.test(pin)));
        await initializeGalleryPins(slug, "legacy");
        assert.deepEqual(await readPins(), generated);
      });
  },
);

test("multi-photo transfers and shared references preserve gallery originals", async (t) => {
  t.mock.method(load("@/lib/gallery-recovery.ts").recoveryStore,"stage",async details=>({...details,id:require("crypto").randomUUID()}));
  let manifest,
    rev = 1;
  t.mock.method(galleryStorage(), "send", async (cmd) => {
    if (cmd.constructor.name === "GetObjectCommand")
      return { ETag: String(rev), Body: { transformToString: async () => JSON.stringify(manifest) } };
    assert.equal(cmd.constructor.name, "PutObjectCommand");
    assert.equal(cmd.input.IfMatch, String(rev));
    manifest = JSON.parse(cmd.input.Body);
    return { ETag: String(++rev) };
  });
  const { libraryPhotos } = load("@/lib/gallery-library.ts");
  for (const petal of [true, false])
    await withStudio(petal, async () => {
      const base = "https://cdn.roselanesbyjeev.in/" + storagePrefix("project");
      const p = (n) => ({
        name: n,
        original: base + "original/" + n + ".jpg",
        display: base + "display/" + n + ".webp",
        thumb: base + "thumb/" + n + ".webp",
      });
      manifest = {
        projectName: "X",
        coverImage: p("a").display,
        albums: [
          {
            id: "one",
            name: "One",
            sections: [
              { name: "A", photos: [p("a"), p("b"), p("c")] },
              { name: "B", photos: [p("d")] },
            ],
          },
          { id: "two", name: "Two", sections: [{ name: "C", photos: [p("z")] }] },
        ],
      };
      const run = (mode, indices, source, tab, destination, target, sortBy) =>
        editGallery("project", {
          revision: String(rev),
          action: "organize",
          sortBy,
          mode,
          indices,
          source,
          tab,
          destination,
          target,
        });
      const names = (...args) =>
        libraryPhotos(manifest, ...args)
          .map((l) => l.photo.name)
          .join("");
      await run("move", [1, 0], "one", 0, "two", 0);
      assert.equal(names("two", 0), "baz");
      assert.equal(names("one"), "cd");
      assert.equal(manifest.coverImage, p("a").display);
      await run("copy", [0, 1], "two", 0, "one", 1);
      assert.equal(names("one"), "bacd");
      assert.equal(names("one", 1), "bad");
      assert.equal(names().length, 5);
      await run("remove", [1], "one", 1);
      assert.equal(names("two"), "baz");
      await run("order", [2, 1, 0], "two");
      assert.equal(manifest.albums[1].sortBy, "custom");
      const saved = await run("order", [1, 2, 0], "two", undefined, undefined, undefined, "name");
      assert.equal(saved.albums[1].sortBy, "name");
      assert.equal(names("two"), "abz");
      const tabOrder = await run("order", [1, 0, 2], "two", 0, undefined, undefined, "date");
      assert.equal(tabOrder.albums[1].sections[0].sortBy, "date");
      assert.equal(tabOrder.albums[1].sortBy, "name");
      await run("order", [1, 0, 2], "two", 0);
      assert.equal(manifest.albums[1].sections[0].sortBy, "custom");
      await run("order", [2, 0, 1], "two");
      assert.equal(names("two"), "zab");
      assert.equal(names("two", 0), "baz");
      await assert.rejects(run("order", [1, 1], "one", 0));
      await assert.rejects(run("move", [99], "one", 0, "two", 0));
      await assert.rejects(run("move", [0], "one", 0, "bad", 0));
      assert.equal(names().length, 5);
      await editGallery("project", {
        action: "delete-tab",
        album: "one",
        section: 1,
        target: 0,
        revision: String(rev),
      });
      assert.equal(manifest.albums[0].sections.length, 2);
      assert.equal(names("one", 1), "a", "older dashboard removals keep photos in All");
      assert.equal(names().length, 5);
      assert.equal(names("one", 0), "bdc");
      const tabPhotos = (indices, mode, deleteTab = false) =>
        editGallery("project", {
          revision: String(rev), action: "tab-photos", album: "one", section: 0, indices, mode, deleteTab,
        });
      const previous = names("one");
      await tabPhotos([1], "detach");
      assert.equal(names("one", 0), "bc");
      assert.equal(names("one"), previous);
      await assert.rejects(tabPhotos([0], "delete", true));
      await tabPhotos([0], "delete");
      assert.equal(names("one", 0), "c");
      assert.ok(!names("one").includes("b"));
      assert.equal(names("two"), "zab");
      await tabPhotos([0], "detach", true);
      assert.equal(manifest.albums[0].sections.length, 1);
      assert.equal(manifest.albums[0].sections[0].name, "Photos");
      assert.equal(names().length, 5);
    });
});

test("watermark changes only project settings and never writes a photo", async (t) => {
  const sharp = require("sharp");
  const bytes = await sharp({ create: { width: 40, height: 20, channels: 4, background: "white" } })
    .png()
    .toBuffer();
  const logo = "data:image/png;base64," + bytes.toString("base64");
  const mark = { logo, enabled: true, x: 100, y: 100, padding: 2, size: 18, opacity: 65, ratio: 2 };
  let gallery,
    revision = 1;
  t.mock.method(galleryStorage(), "send", async (cmd) => {
    if (cmd.constructor.name === "GetObjectCommand")
      return { ETag: String(revision), Body: { transformToString: async () => JSON.stringify(gallery) } };
    assert.equal(cmd.constructor.name, "PutObjectCommand");
    assert.match(cmd.input.Key, /\.json$/);
    gallery = JSON.parse(cmd.input.Body);
    return { ETag: String(++revision) };
  });
  for (const petal of [true, false]) {
    const previous = {
      projectName: "Event",
      coverImage: "cover",
      albums: [
        {
          id: "a",
          name: "Album",
          coverFocus: { x: 32, y: 71 },
          sections: [{ name: "All", photos: [{ thumb: "t", display: "d", original: "original" }] }],
        },
      ],
    };
    gallery = structuredClone(previous);
    const update = (watermark) =>
      withStudio(petal, () =>
        editGallery("event", { revision: String(revision), action: "watermark", watermark }),
      );
    await assert.rejects(update({ ...mark, logo: "data:image/svg+xml,<svg/>" }));
    await assert.rejects(update({ ...mark, x: 101 }));
    assert.deepEqual(gallery, previous);
    const saved = await update({ ...mark, ratio: 999 });
    assert.deepEqual(saved.watermark, mark);
    assert.deepEqual(gallery, { ...previous, watermark: mark });
    await update({ ...mark, enabled: false });
    assert.deepEqual(gallery, { ...previous, watermark: { ...mark, enabled: false } });
  }
});

test("published links and reversible layouts preserve album IDs, tabs and photos", async (t) => {
  const { requireGallery } = load("@/lib/gallery-admin-r2.ts");
  const { manifestKey } = load("@/lib/gallery-project-r2.ts");
  const objects = new Map();
  t.mock.method(galleryStorage(), "send", async (cmd) => {
    const { Key, Prefix, Body, Metadata, IfNoneMatch, IfMatch } = cmd.input;
    if (cmd.constructor.name === "ListObjectsV2Command")
      return { Contents: [...objects.keys()].filter((key) => key.startsWith(Prefix)).map((Key) => ({ Key })) };
    const old = objects.get(Key);
    if (cmd.constructor.name === "GetObjectCommand") {
      assert.ok(old);
      return { ...old, Body: { transformToString: async () => old.Body } };
    }
    assert.equal(cmd.constructor.name, "PutObjectCommand");
    if (old) assert.equal(IfMatch, old.ETag);
    else assert.equal(IfNoneMatch, "*");
    const ETag = require("node:crypto").randomUUID();
    objects.set(Key, { Body, Metadata, ETag });
    return { ETag };
  });
  for (const petal of [false, true])
    await withStudio(petal, async () => {
      const slug = "Legacy-Event";
      const album = { id: "day", name: "Day", sections: [{ name: "Party", photos: [{ display: "photo" }] }] };
      objects.set(manifestKey(slug), {
        ETag: "1",
        Metadata: { "project-id": "abc" },
        Body: JSON.stringify({ projectName: "Party", albums: [album] }),
      });
      const edit = async (body) => editGallery(slug, { ...body, revision: objects.get(manifestKey(slug)).ETag });
      await edit({ action: "link", link: "Family Party" });
      await edit({ action: "link", link: "event-2" });
      const direct = await edit({ action: "layout", layout: "direct" });
      assert.deepEqual(direct.albums, [album]);
      const named = await edit({ action: "layout", layout: "albums", name: "Celebration" });
      assert.deepEqual(named.albums, [{ ...album, name: "Celebration" }]);
      for (const url of [slug, "family-party", "event-2"]) {
        const item = await requireGallery(url, true);
        assert.equal(item.slug, slug);
        assert.equal(item.metadata["project-id"], "abc");
        assert.equal(item.gallery.layout, "albums");
      }
      await assert.rejects(requireGallery("family-party"));
      objects.set(manifestKey("occupied"), { ETag: "2", Body: "{}" });
      await assert.rejects(edit({ action: "link", link: "occupied" }), /taken/);
      await edit({ action: "add-album", name: "Second" });
      const before = (await requireGallery(slug)).gallery.albums;
      await edit({ action: "layout", layout: "direct" });
      assert.deepEqual((await edit({ action: "layout", layout: "albums" })).albums, before);
    });
});

test("only implicit album filters are hidden", () => {
  const { hasGalleryTabs } = load("@/lib/gallery-library.ts");
  const tabs = (...names) => hasGalleryTabs({ sections: names.map(name => ({ name, photos: [] })) });
  for (const name of ["Photos", "default", " DEFAULT ", ""]) assert.equal(tabs(name), false);
  assert.equal(tabs("Ceremony"), true);
  assert.equal(tabs("Photos", "Reception"), true);
  assert.equal(tabs("default", "Photos"), false);
});

test("gallery templates validate only the supported settings", () => {
  const { templates, preset, readDesign } = load("@/lib/gallery-design.ts");
  assert.ok(Object.keys(templates).length >= 5);
  for (const name of Object.keys(templates)) {
    const d = preset(name);
    assert.deepEqual(readDesign(d), d);
    for (const patch of [
      { palette: "toString" },
      { font: "url(bad)" },
      { gap: 100 },
      { size: 0 },
      { cover: "unknown" },
    ])
      assert.equal(readDesign({ ...d, ...patch }), undefined);
  }
});

test(
  "five-minute recovery persists across sessions, keeps later edits and safely expires in both studios",
  { skip: !process.env.PIXORA_TEST_DATABASE_URL },
  async (t) => {
    process.env.DATABASE_URL = process.env.PIXORA_TEST_DATABASE_URL;
    const { prisma } = load("@/lib/prisma.ts");
    const { restoreRecovery, recentDeletions, expireRecovery } = load("@/lib/gallery-recovery.ts");
    const { readGallery, deleteGallery } = load("@/lib/gallery-admin-r2.ts");
    const { preset } = load("@/lib/gallery-design.ts");
    const { manifestKey } = load("@/lib/gallery-project-r2.ts");
    const slug = "example-" + require("crypto").randomUUID();
    t.after(
      async () =>
        prisma.$executeRaw`DELETE FROM public."GalleryAccess" WHERE starts_with(project,'recovery:') AND state->>'slug'=${slug}`,
    );
    let g,
      metadata,
      rev = 1;
    const deleted = [];
    t.mock.method(galleryStorage(), "send", async (cmd) => {
      const { Body, IfMatch, Metadata } = cmd.input;
      switch (cmd.constructor.name) {
        case "GetObjectCommand":
          return {
            Body: { transformToString: async () => JSON.stringify(g) },
            ETag: String(rev),
            Metadata: metadata,
          };
        case "PutObjectCommand":
          assert.equal(IfMatch, String(rev));
          g = JSON.parse(Body);
          metadata = Metadata;
          return { ETag: String(++rev) };
        case "ListObjectsV2Command":
          return {
            Contents: [
              { Key: manifestKey(slug) },
              { Key: storagePrefix(slug) + "one/original/b.jpg" },
              { Key: "other/key" },
            ],
          };
        case "DeleteObjectsCommand":
          deleted.push(...cmd.input.Delete.Objects.map((x) => x.Key));
          return {};
        default:
          throw Error("Unexpected command");
      }
    });
    for (const petal of [false, true])
      await withStudio(petal, async () => {
        const url = "https://cdn.roselanesbyjeev.in/" + storagePrefix(slug);
        const photo = (id) => ({
          id,
          original: url + id + ".jpg",
          display: url + id + ".webp",
          thumb: url + id + "t.webp",
        });
        const [a, b, c] = ["a", "b", "c"].map(photo);
        metadata = { "project-id": "stable", access: "pins" };
        deleted.length = 0;
        g = {
          projectName: "Test",
          coverImage: a.display,
          coverFocus: { x: 45, y: 42 },
          albums: [
            {
              id: "one",
              name: "One",
              coverImage: a.display,
              sections: [
                { name: "A", photos: [a, b] },
                { name: "B", photos: [c] },
              ],
            },
            { id: "two", name: "Two", sections: [{ name: "Photos", photos: [b] }] },
          ],
        };
        const edit = async (body) => editGallery(slug, { revision: (await readGallery(slug)).revision, ...body });
        const expire = async (id) => {
          await prisma.$executeRaw`UPDATE public."GalleryAccess" SET state=jsonb_set(state,'{expiresAt}','0') WHERE state->>'id'=${id} AND starts_with(project,'recovery:')`;
          await assert.rejects(restoreRecovery(id), /window/);
          await expireRecovery(id);
          await expireRecovery(id);
        };
        const start = Date.now();
        const { undo } = await edit({ action: "delete-photo", album: "one", section: 0, index: 0 });
        assert.equal(g.coverImage, b.display);
        assert.ok(undo.expiresAt >= start + 300000);
        assert.equal((await recentDeletions()).entries.find((e) => e.id === undo.id).expiresAt, undo.expiresAt);
        await assert.rejects(
          withStudio(!petal, () => restoreRecovery(undo.id)),
          /expired/,
        );
        await assert.rejects(expireRecovery(undo.id), /deadline/);
        await edit({ action: "rename", name: "Kept" });
        await edit({ action: "design", design: preset("Nocturne") });
        await edit({ action: "add-tab", name: "Later", album: "one" });
        await restoreRecovery(undo.id);
        assert.equal(g.coupleNames, "Kept");
        assert.equal(g.design.template, "Nocturne");
        assert.deepEqual(
          g.albums[0].sections.map((s) => s.name),
          ["A", "B", "Later"],
        );
        assert.deepEqual(g.albums[0].sections[0].photos, [a, b]);
        assert.equal(g.coverImage, a.display);
        assert.equal(g.coverFocus.y, 42);
        assert.equal(deleted.length, 0);
        const tab = await edit({
          action: "tab-photos",
          mode: "detach",
          album: "one",
          section: 1,
          indices: [0],
          deleteTab: true,
        });
        await restoreRecovery(tab.undo.id);
        assert.deepEqual(g.albums[0].sections[1].photos, [c]);
        // Both copies of the shared photo are removed. Restoring one, then
        // deleting that copy again gives it a new, independent deadline.
        const first = await edit({ action: "delete-photo", album: "one", section: 0, index: 1 });
        const second = await edit({ action: "delete-photo", album: "two", section: 0, index: 0 });
        await restoreRecovery(first.undo.id);
        const third = await edit({ action: "delete-photo", album: "one", section: 0, index: 1 });
        await expire(second.undo.id);
        assert.equal(deleted.length, 0);
        await restoreRecovery(third.undo.id);
        assert.deepEqual(g.albums[0].sections[0].photos, [a, b]);
        await edit({
          action: "organize",
          mode: "copy",
          source: "one",
          tab: 0,
          indices: [1],
          destination: "two",
          target: 0,
        });
        const original = structuredClone(g);
        const project = await deleteGallery(slug, String(rev));
        await assert.rejects(readGallery(slug), /not found/);
        await assert.rejects(deleteGallery(slug, String(rev)));
        await restoreRecovery(project.undo.id);
        assert.deepEqual(g, original);
        assert.equal(metadata.access, "pins");
        const album = await edit({ action: "delete-album", album: "one" });
        assert.equal(deleted.length, 0);
        await expire(album.undo.id);
        assert.equal((await readGallery(slug)).revision, album.revision);
        assert.equal(deleted.length, 6);
        assert.ok(!deleted.some((k) => k.endsWith("b.jpg")));
        assert.equal(g.albums[0].sections[0].photos[0].id, b.id);
        const last = await deleteGallery(slug, album.revision);
        await expire(last.undo.id);
        assert.equal(deleted.length, 7);
        assert.equal(metadata["gallery-deleted"], "complete");
      });
  },
);
