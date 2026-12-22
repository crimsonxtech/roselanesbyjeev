const { test } = require("node:test");
const assert = require("node:assert/strict");
const root = require("node:path").resolve(__dirname, "..");
const load = require("jiti").createJiti(__filename, { alias: { "@": root } });
const { GalleryJobs, addUnique } = load("@/components/dashboard/gallery-jobs.ts");
const { prepareGalleryFiles } = load("@/components/dashboard/gallery-upload.ts");

function setup() {
  global.window = Object.assign(new EventTarget(), {
    location: { origin: "https://example.invalid" }, setTimeout, clearTimeout, confirm: () => true,
  });
  const data = {};
  Object.defineProperty(global, "localStorage", { configurable: true, value: Object.assign(data, {
    getItem: k => data[k], setItem: (k, v) => data[k] = v, removeItem: k => delete data[k],
  }) });
  const puts = [];
  global.XMLHttpRequest = class {
    upload = {};
    open(_, url) { this.url = url; }
    setRequestHeader() {}
    send(file) {
      assert.ok(file.size);
      puts.push(this.url);
      this.status = 200;
      setTimeout(() => this.onload(), 1);
    }
  };
  return puts;
}
function makeJob(name, count) {
  const files = Array.from({ length: count }, (_, i) => new File(["image"], i + ".jpg", {type:"image/jpeg", lastModified:1}));
  return { name, id: crypto.randomUUID(), albums: [{ id:"event", name:"Event", photos: prepareGalleryFiles(files) }] };
}

test("two projects overlap, warn only while active and restore private drafts by studio and user", async () => {
  const puts = setup();
  const store = new GalleryJobs(true, "admin");
  global.fetch = async (url, init) => {
    assert.equal(url.searchParams.get("studio"), "petalstories");
    return Response.json(init.method === "POST" ? {uploadUrl: JSON.parse(init.body).project} : {width:20,height:10});
  };
  const first = makeJob("first", 40), second = makeJob("second", 4);
  store.jobs.push(first, second);
  const tasks = store.jobs.map(j => store.upload(j, j.albums[0]));
  const leave = () => window.dispatchEvent(new Event("beforeunload", {cancelable:true}));
  assert.equal(leave(), false);
  await Promise.all(tasks);
  assert.equal(leave(), true);
  assert.equal(puts.length, 44);
  assert.ok(puts.indexOf("second") >= 0 && puts.indexOf("second") < 40);
  assert.equal(new GalleryJobs(false, "admin").jobs.length, 0);
  assert.equal(new GalleryJobs(true, "other").jobs.length, 0);
  const drafts = new GalleryJobs(true, "admin").jobs;
  assert.equal(drafts.length, 2);
  assert.ok(drafts.every(j => j.albums[0].photos.every(p => p.result && !p.file.size)));
});

test("lost checkpoint response and reload resume without sending saved originals again", async () => {
  const puts = setup();
  const store = new GalleryJobs(false, "admin");
  const job = makeJob("wedding", 52);
  job.target = {revision:"0",section:0};
  const album = job.albums[0];
  store.jobs.push(job);
  const photos = [], batches = [];
  global.fetch = async (url, init) => {
    assert.equal(url.searchParams.has("studio"), false);
    const body = JSON.parse(init.body || "{}");
    if (body.scan) return Response.json({photos:[]});
    if (init.method === "POST") return Response.json({uploadUrl:body.id});
    if (init.method === "PUT") return Response.json({width:20,height:10});
    if (init.method === "PATCH") {
      assert.equal(body.revision, String(photos.length));
      photos.push(...body.photos);
      batches.push(body.photos.length);
      if (batches.length === 2) throw Error("Response lost");
    }
    return Response.json({revision:String(photos.length),highlights:[],albums:[{sections:[{photos}]}]});
  };
  await store.upload(job, album);
  assert.equal(job.error, "Response lost");
  assert.equal(job.saved, 24);
  const restored = new GalleryJobs(false, "admin");
  const next = restored.jobs[0];
  const pending = next.albums[0];
  assert.equal(pending.photos.filter(p => p.missingSize).length, 4);
  addUnique(pending.photos, album.photos);
  await restored.upload(next, pending);
  assert.deepEqual(batches, [24,24,4]);
  assert.equal(restored.jobs.length, 0);
  assert.equal(puts.length, 52);
  assert.equal(new Set(photos.map(p => p.id)).size, 52);
});

test("album recovery only lists unlinked originals and never writes storage", async t => {
  Object.assign(process.env, {
    PIXORA_R2_ACCOUNT_ID: "offline", PIXORA_R2_ACCESS_KEY_ID: "test", PIXORA_R2_SECRET_ACCESS_KEY: "test",
    NEXT_PUBLIC_PIXORA_R2_BASE_URL: "https://cdn.example.invalid",
  });
  const { withStudio } = load("@/lib/studio-server.ts");
  const { galleryStorage } = load("@/lib/gallery-project-r2.ts");
  const { unlinkedPhotos } = load("@/lib/gallery-admin-r2.ts");
  const prefix = "petalstories/project/events/";
  const [linked, deleted, orphan] = Array.from({length:3}, () => crypto.randomUUID());
  const original = id => prefix + "original/" + id + ".jpg";
  const manifest = {
    projectName: "project", pendingRemoval:[original(deleted)],
    albums:[{id:"events", sections:[{photos:[{id:linked,original:"https://cdn.example.invalid/" + original(linked)}]}]}],
  };
  t.mock.method(galleryStorage(), "send", async command => {
    switch (command.constructor.name) {
      case "HeadObjectCommand": return {};
      case "GetObjectCommand": return {ETag:"rev",Body:{transformToString:async () => JSON.stringify(manifest)}};
      case "ListObjectsV2Command":
        assert.equal(command.input.Prefix, prefix);
        return {Contents:[original(linked),original(deleted),original(orphan),prefix+"thumb/"+orphan+".webp"].map(Key => ({Key,Size:100}))};
      default: throw Error("Unexpected storage operation");
    }
  });
  const {photos} = await withStudio(true, () => unlinkedPhotos({project:"project",album:"events",existing:true}));
  assert.deepEqual(photos.map(p => p.id), [orphan]);
  assert.ok(photos[0].preview.endsWith(orphan+".webp"));
});

test("discover unpublished folders and resume a full selection with only one new PUT", async t => {
  const puts = setup();
  const { withStudio } = load("@/lib/studio-server.ts");
  const { galleryStorage } = load("@/lib/gallery-project-r2.ts");
  const { listGalleries, unlinkedPhotos } = load("@/lib/gallery-admin-r2.ts");
  const { matchOriginals } = load("@/components/dashboard/gallery-jobs.ts");
  const { S3ServiceException } = require("@aws-sdk/client-s3");
  const id = crypto.randomUUID();
  const key = "petalstories/wedding/event/original/" + id + ".jpg";
  const etag = require("node:crypto").createHash("md5").update("image").digest("hex");
  t.mock.method(galleryStorage(), "send", async command => {
    if (["GetObjectCommand","HeadObjectCommand"].includes(command.constructor.name))
      throw new S3ServiceException({name:"NoSuchKey",$fault:"client",$metadata:{httpStatusCode:404}});
    assert.equal(command.constructor.name, "ListObjectsV2Command");
    if (command.input.Delimiter) return {CommonPrefixes:[{Prefix:"petalstories/wedding/"},{Prefix:"petalstories/unrelated/"}]};
    return {Contents:key.startsWith(command.input.Prefix) ? [{Key:key,Size:5,ETag:'"'+etag+'"'}] : []};
  });
  const {items} = await withStudio(true, () => listGalleries());
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].interrupted, ["event"]);
  const prepared = [];
  global.fetch = async (url, init) => {
    const body = JSON.parse(init.body || "{}");
    if (body.scan) return Response.json(await withStudio(true, () => unlinkedPhotos(body)));
    if (init.method === "POST") return Response.json({uploadUrl:body.id});
    if (init.method === "PUT") prepared.push(body.id);
    return Response.json({width:20,height:10});
  };
  const store = new GalleryJobs(true,"admin");
  const job = await store.recover(items[0].slug,items[0].interrupted);
  assert.equal(job.error, "");
  const album = job.albums[0];
  const files = ["image","other"].map((content,i) => new File([content],i+".jpg",{type:"image/jpeg"}));
  addUnique(album.photos, await matchOriginals(album.photos,prepareGalleryFiles(files)));
  assert.equal(album.photos.length,2);
  assert.equal(album.photos[0].file.name,"0.jpg");
  await store.upload(job,album);
  assert.equal(job.error,"");
  assert.equal(prepared.length,2);
  assert.deepEqual(puts,[album.photos[1].id]);
  assert.equal(album.photos[0].result.id,id);
});

test("gallery and album covers stay independent across reordering and deletion", async t => {
  Object.assign(process.env, {
    PIXORA_R2_ACCOUNT_ID:"offline", PIXORA_R2_ACCESS_KEY_ID:"test", PIXORA_R2_SECRET_ACCESS_KEY:"test",
  });
  const { withStudio } = load("@/lib/studio-server.ts");
  const { galleryStorage } = load("@/lib/gallery-project-r2.ts");
  const { editGallery } = load("@/lib/gallery-admin-r2.ts");
  let gallery, revision = 1;
  t.mock.method(galleryStorage(), "send", async command => {
    if (command.constructor.name === "GetObjectCommand")
      return {ETag:String(revision),Body:{transformToString: async () => JSON.stringify(gallery)}};
    assert.equal(command.constructor.name,"PutObjectCommand");
    assert.equal(command.input.IfMatch,String(revision));
    gallery = JSON.parse(command.input.Body);
    return {ETag:String(++revision)};
  });
  for (const petal of [true,false]) {
    const photos = ["first","second","third"].map(display => ({display,thumb:display+"-thumb"}));
    gallery = { projectName:"Project",coverImage:"first",albums:[
      {id:"one",coverImage:"first",sections:[{photos}]},{id:"two",sections:[]},
    ]};
    const edit = operation => withStudio(petal, () => editGallery("project",{
      revision:String(revision),album:"one",section:0,...operation,
    }));
    await edit({action:"set-cover",scope:"gallery",index:1});
    await edit({action:"set-cover",scope:"album",index:2});
    await edit({action:"order-photos",order:[0,2,1]});
    assert.equal(gallery.coverImage,"second");
    assert.equal(gallery.albums[0].coverImage,"third");
    assert.equal(gallery.albums[0].thumbnail,"third-thumb");
    await edit({action:"delete-photo",index:2});
    assert.equal(gallery.coverImage,"third");
    await edit({action:"delete-photo",index:1});
    assert.equal(gallery.coverImage,"first");
    assert.equal(gallery.albums[0].thumbnail,"first-thumb");
    await assert.rejects(edit({action:"set-cover",scope:"gallery",index:99}));
  }
});
