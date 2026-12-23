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
  t.mock.method(load("@/lib/gallery-recovery.ts").recoveryStore,"stage",async details=>({...details,id:require("crypto").randomUUID()}));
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
    const focus = {x:20,y:70};
    const albumFocus = {x:80,y:15};
    const before = structuredClone(gallery);
    assert.deepEqual((await edit({action:"set-cover-focus",scope:"gallery",focus})).coverFocus,focus);
    await edit({action:"set-cover-focus",scope:"album",focus:albumFocus});
    before.coverFocus = focus;
    before.albums[0].coverFocus = albumFocus;
    assert.deepEqual(gallery, before);
    await assert.rejects(edit({action:"set-cover-focus",scope:"gallery",focus:{x:101,y:50}}));
    assert.deepEqual(gallery,before);
    await edit({action:"set-cover-focus",scope:"album"});
    assert.equal(gallery.albums[0].coverFocus,undefined);
    assert.deepEqual(gallery.coverFocus,focus);
    await edit({action:"set-cover",scope:"gallery",index:1,focus:albumFocus});
    assert.deepEqual(gallery.coverFocus,albumFocus);
    await edit({action:"set-cover",scope:"album",index:2});
    await edit({action:"order-photos",order:[0,2,1]});
    assert.equal(gallery.coverImage,"second");
    assert.equal(gallery.albums[0].coverImage,"third");
    assert.equal(gallery.albums[0].thumbnail,"third-thumb");
    await edit({action:"delete-photo",index:2});
    assert.equal(gallery.coverImage,"third");
    assert.equal(gallery.coverFocus,undefined);
    await edit({action:"delete-photo",index:1});
    assert.equal(gallery.coverImage,"first");
    assert.equal(gallery.albums[0].thumbnail,"first-thumb");
    await assert.rejects(edit({action:"set-cover",scope:"gallery",index:99}));
    gallery.albums = [{id:"one",coverImage:"first",sections:[{photos}]}];
    await edit({action:"set-cover",scope:"album",index:1,focus:albumFocus});
    assert.equal(gallery.albums[0].coverImage,"second");
    assert.equal(gallery.albums[0].thumbnail,"second-thumb");
    assert.equal(gallery.coverImage,"first");
    assert.deepEqual(gallery.albums[0].sections[0].photos,photos);
    assert.deepEqual(gallery.albums[0].coverFocus,albumFocus);
  }
});

test("legacy 938/940 draft restores failures, retries only selected originals and publishes only ready photos", async () => {
  for (const petal of [true,false]) {
    const puts = setup();
    const store = new GalleryJobs(petal,"admin");
    const job = makeJob("example",940);
    job.checked = true;
    const photos = job.albums[0].photos;
    photos.forEach((p,i) => {
      p.sourceUploaded = true;
      if (i < 938) {
        p.state = "ready";
        p.result = {id:p.id,type:p.type,name:p.file.name,width:1280,height:720};
      } else {
        p.state = i === 938 ? "queued" : "failed";
        p.error = "This photo could not be decoded. Use a valid image under 80 megapixels.";
      }
    });
    store.jobs.push(job);
    store.update(job);
    const restored = new GalleryJobs(petal,"admin");
    const draft = restored.jobs[0];
    const album = draft.albums[0];
    const failed = album.photos.filter(p => p.state === "failed");
    assert.deepEqual(failed.map(p => p.file.name),["938.jpg","939.jpg"]);
    const retries = [];
    let published;
    global.fetch = async (url,init) => {
      assert.equal(url.searchParams.has("studio"),petal);
      const data = JSON.parse(init.body);
      if (init.method === "PUT") {
        retries.push(data.id);
        return Response.json({width:720,height:480});
      }
      assert.equal(url.pathname,"/api/dashboard/gallery");
      published = data.albums[0].photos;
      return Response.json({path:"/example"});
    };
    const retry = new GalleryJobs(petal,"admin");
    const retryJob = retry.jobs[0];
    await retry.upload(retryJob,retryJob.albums[0],new Set([failed[0].id]));
    assert.deepEqual(retries,[failed[0].id]);
    assert.equal(retryJob.albums[0].photos[938].state,"ready");
    assert.equal(retryJob.albums[0].photos[939].state,"failed");
    await restored.publish(draft,false,()=>{});
    assert.equal(published,undefined);
    await restored.publish(draft,true,()=>{});
    assert.deepEqual(published.map(p => p.id),photos.slice(0,938).map(p=>p.id));
    assert.equal(restored.jobs.length,0);
    assert.equal(puts.length,0);
  }
});

test("high resolution JPEG originals generate previews and unreadable headers get a specific error", async () => {
  const {prepareGalleryVariants} = load("@/lib/gallery-project-r2.ts");
  const sharp = require("sharp");
  await assert.rejects(prepareGalleryVariants(Buffer.from("bad photo")), /image header/);
  const jpeg = await sharp({create:{width:10000,height:8100,channels:3,background:"white"}}).jpeg().toBuffer();
  const result = await prepareGalleryVariants(jpeg);
  assert.equal(result.width,2400);
  assert.equal((await sharp(result.thumb).metadata()).width,640);
});

test("second laptop reuses 938 complete photos and repairs only the two missing variants in both studios", async t => {
  Object.assign(process.env, {
    PIXORA_R2_ACCOUNT_ID:"offline", PIXORA_R2_ACCESS_KEY_ID:"test", PIXORA_R2_SECRET_ACCESS_KEY:"test",
  });
  const {withStudio} = load("@/lib/studio-server.ts");
  const {galleryStorage, storedDimensions, optimizePhoto, getPhotoUpload} = load("@/lib/gallery-project-r2.ts");
  const {unlinkedPhotos} = load("@/lib/gallery-admin-r2.ts");
  const {S3ServiceException} = require("@aws-sdk/client-s3");
  const sharp = require("sharp");
  const src = sharp({create:{width:113,height:79,channels:3,background:"red"}});
  const original = await src.clone().jpeg().toBuffer();
  const display = await src.clone().webp().toBuffer();
  const ids = Array.from({length:940},()=>crypto.randomUUID());
  for (const petal of [true,false]) {
    const puts = setup();
    const prefix = (petal ? "petalstories" : "roselanesbyjeev") + "/example/event/";
    const objects = new Map();
    for (const [i,id] of ids.entries()) {
      objects.set(prefix+"original/"+id+".jpg",original);
      if (i!==938) objects.set(prefix+"thumb/"+id+".webp",display);
      if (i!==939) objects.set(prefix+"display/"+id+".webp",display);
    }
    const writes = [], reads = [], conversions = [];
    const mock = t.mock.method(galleryStorage(),"send",async command=>{
      const {Key,Prefix,Range,Body,ContinuationToken} = command.input;
      if (command.constructor.name==="ListObjectsV2Command") {
        assert.equal(Prefix,prefix);
        const start=Number(ContinuationToken || 0);
        return {Contents:[...objects].slice(start,start+1000).map(([Key,data])=>({Key,Size:data.length})),
          NextContinuationToken:start+1000<objects.size ? String(start+1000) : undefined};
      }
      if (command.constructor.name==="PutObjectCommand") {
        writes.push(Key);
        objects.set(Key,Body);
        return {};
      }
      if (!objects.has(Key)) throw new S3ServiceException({name:"NoSuchKey",$fault:"client",$metadata:{httpStatusCode:404}});
      const data=objects.get(Key);
      if (command.constructor.name==="HeadObjectCommand") return {ContentLength:data.length};
      if (Key.includes("/original/")) reads.push(Key);
      else assert.equal(Range,"bytes=0-31");
      return {ContentType:"image/jpeg",ContentLength:data.length,Body:{transformToByteArray:async()=>Range?data.subarray(0,32):data}};
    });
    global.fetch = async (url,init)=>withStudio(petal,async()=>{
      assert.equal(url.searchParams.has("studio"),petal);
      const data=JSON.parse(init.body || "{}");
      if (data.scan) return Response.json(await unlinkedPhotos(data));
      if (data.dimensions) return Response.json(await storedDimensions(data));
      if (init.method==="PUT") {
        conversions.push(data.id);
        const {keys,type}=getPhotoUpload(data);
        return Response.json(await optimizePhoto(keys,type,!data.fresh));
      }
      assert.equal(init.method,"GET");
      return Response.json({available:true});
    });
    const store=new GalleryJobs(petal,"admin");
    const job=await store.recover("example",["event"]);
    const album=job.albums[0];
    assert.equal(job.error,"");
    assert.equal(album.photos.filter(p=>p.result).length,938);
    assert.equal(album.photos[0].result.width,113);
    assert.equal(album.photos[0].result.height,79);
    await store.upload(job,album);
    assert.equal(job.error,"");
    assert.deepEqual(conversions.sort(),ids.slice(938).sort());
    assert.equal(reads.length,2);
    assert.deepEqual(writes.sort(),[prefix+"thumb/"+ids[938]+".webp",prefix+"display/"+ids[939]+".webp"].sort());
    assert.equal(puts.length,0);
    const other=new GalleryJobs(petal,"another-device");
    const complete=await other.recover("example",["event"]);
    assert.equal(complete.albums[0].photos.filter(p=>p.result).length,940);
    assert.equal(writes.length,2);
    assert.equal(reads.length,2);
    mock.mock.restore();
  }
});

test("custom links stay separate from titles and public access is opt-in across studios", async () => {
  for (const petal of [false, true]) {
    const puts = setup();
    const store = new GalleryJobs(petal, "admin");
    const job = Object.assign(makeJob("Reception", 1), { direct: true, link: "custom-link", publicAccess: petal });
    job.albums[0].name = "Photos";
    store.jobs.push(job);
    await assert.rejects(store.check(makeJob("Custom Link", 1)), /different link/);
    const changes = [];
    global.fetch = async (url, init) => {
      const body = init.body && JSON.parse(init.body);
      if (url.pathname.endsWith("/access")) changes.push(body);
      if (url.pathname.endsWith("/gallery") && body) {
        assert.equal(body.link, job.link);
        assert.equal(body.name, job.name);
        return Response.json({path:"/custom-link"});
      }
      return Response.json(body ? {uploadUrl:body.project} : {width:20,height:10});
    };
    await store.upload(job, job.albums[0]);
    assert.deepEqual(puts, [job.link]);
    const restored = new GalleryJobs(petal, "admin").jobs[0];
    assert.equal(restored.link, job.link);
    assert.equal(restored.direct, true);
    let published;
    await store.publish(job, false, path => published=path);
    assert.equal(published, "/custom-link", job.error);
    assert.deepEqual(changes, petal ? [{action:"visibility",visibility:"public",projectId:job.id}] : []);
  }
});

test("event covers persist in drafts and must come from the same event", async () => {
  setup();
  const {validateAlbums}=load("@/lib/gallery-project-r2.ts");
  const store=new GalleryJobs(false,"admin");
  const job=makeJob("Reception",2);
  const event=job.albums[0];
  const photos=event.photos.map(p=>p.result={id:p.id,type:p.type,width:600,height:400,name:p.file.name});
  event.coverId=photos[1].id;
  store.jobs.push(job);
  store.update(job);
  assert.equal(new GalleryJobs(false,"admin").jobs[0].albums[0].coverId,photos[1].id);
  const input={name:event.name,photos,coverId:event.coverId};
  const [saved]=validateAlbums([input]);
  assert.equal(saved.coverId,photos[1].id);
  assert.deepEqual(saved.photos.map(p=>p.id),photos.map(p=>p.id));
  assert.throws(()=>validateAlbums([{...input,coverId:crypto.randomUUID()}]),/cover from this event/);
});
