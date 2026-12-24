const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const load = require("jiti").createJiti(__filename, { alias: { "@": root } });

// Only exercise local signing. No network, database or real credentials.
Object.assign(process.env, {
  R2_ACCOUNT_ID: "offline",
  R2_ACCESS_KEY_ID: "offline",
  R2_SECRET_ACCESS_KEY: "offline",
  R2_BUCKET_NAME: "portfolio",
  R2_BASE_PATH: "roselanesbyjeev",
  NEXT_PUBLIC_PIXORA_PREFIX: "roselanesbyjeev",
  R2_PUBLIC_URL: "https://images.example.invalid",
  PETAL_FROM_EMAIL: "",
});

const { studioRoute, isPetal, withStudio } = load("@/lib/studio-server.ts");
const { mediaUrl } = load("@/lib/media.ts");
const { createUploadUrl } = load("@/lib/portfolio.ts");
const { createSiteUploadUrl } = load("@/lib/site-images.ts");
const { storagePrefix } = load("@/lib/gallery-project-r2.ts");
const { studioEmail, sender, studioSubject } = load("@/lib/studio-email.ts");
const { parseSection, resolveSection } = load("@/lib/site-content-validate.ts");

test("public studio follows host and admin selection follows the tab URL", async () => {
  const handler = async () => isPetal();
  const publicRoute = studioRoute(handler);
  const adminRoute = studioRoute(handler, true);
  const request = (host, query = "") => new Request("https://" + host + "/" + query, { headers: { host } });
  const child = request("petalstories.roselanesbyjeev.in");
  const dashboard = request("roselanesbyjeev.in", "?studio=petalstories");
  assert.equal(await publicRoute(child), true);
  assert.equal(await publicRoute(request("petalstories.localhost:3000")), true);
  assert.equal(await publicRoute(dashboard), false);
  assert.equal(await adminRoute(dashboard), true);
  assert.equal(await adminRoute(request("roselanesbyjeev.in")), false);
  assert.throws(isPetal, /Missing studio context/);
});

test("concurrent signers, CDN paths and gallery prefixes stay isolated", async () => {
  await Promise.all([true, false, true, false].map(petal => withStudio(petal, async () => {
    const prefix = petal ? "petalstories" : "roselanesbyjeev";
    for (const sign of [createUploadUrl, createSiteUploadUrl]) {
      const { originalKey, uploadUrl } = await sign("image/jpeg");
      assert.equal(new URL(uploadUrl).pathname, "/" + prefix + "/" + originalKey);
      assert.equal(new URL(mediaUrl(originalKey)).pathname, "/" + prefix + "/" + originalKey);
    }
    assert.equal(storagePrefix("sample"), prefix + "/sample/");
  })));
});

test("defaults round-trip through dashboard validation", () => {
  for (const petal of [true, false]) withStudio(petal, () => {
    for (const key of ["hero", "about", "contact","quote"]) {
      const content = resolveSection(key, null);
      const result = parseSection(key, content);
      assert.equal(result.ok, true, result.error);
      assert.deepEqual(result.data, content);
    }
    const edited={...resolveSection("quote",null),title:"Plan a session",events:["Birthday"],extras:[]};
    assert.deepEqual(resolveSection("quote",edited),edited);
    assert.equal(parseSection("quote",{...edited,events:["A","a"]}).ok,false);
    assert.equal(parseSection("quote",{...edited,budgets:[]}).ok,false);
    assert.equal(resolveSection("hero", null).images[0].url.startsWith("/petalstories/"), petal);
  });
});

test("branding changes template text without changing names in submitted data", () => {
  const name = "Roselanes by Jeev";
  withStudio(true, () => {
    assert.equal(sender(), "Petal Stories <contact@roselanesbyjeev.in>");
    assert.match(studioSubject("Quote"), /Petal Stories/);
    assert.equal(studioEmail`Roselanes by Jeev · ${name}`, "Petal Stories · Roselanes by Jeev");
  });
  withStudio(false, () => assert.equal(studioSubject("Quote"), "Quote"));
});

test("Petal admin quotations validate recipients and escape editable copy", () => {
  const { validate, letter, inbox } = load("@/app/admin/quotation.ts");
  const quote = {
    name: "A & B",
    email: "client@example.com",
    event: "Family ceremony",
    budget: 55000,
    Requirements: [{ title: "1 photographer", detail: "" }],
    Deliverables: [{ title: "Album", detail: "<img src=x>" }],
    "Terms and conditions": [],
  };
  assert.equal(validate(quote), "");
  for (const email of ["", "a@b.com,c@d.com", "a@b.com\nBcc:test@example.com"]) {
    assert.ok(validate({ ...quote, email }));
  }
  assert.ok(validate({ ...quote, budget: 0 }));
  const first = letter(quote, 1);
  assert.match(first, /A &amp; B/);
  assert.match(first, /₹55,000/);
  assert.ok(first.includes("mailto:" + inbox));
  assert.ok(first.includes("tel:+919550044475"));
  assert.ok(first.includes("&lt;img src=x&gt;"));
  assert.equal(first.match(/<img/g)?.length, 1);
  const logo = 'src="https://petalstories.roselanesbyjeev.in/petalstories/logo-email.png"';
  assert.ok(first.includes(logo));
  assert.ok(letter(quote, 1, true).includes('src="/petalstories/logo-email.png"'));
  const revised = letter({ ...quote, budget: 48000 }, 2);
  assert.ok(revised.includes(logo));
  assert.match(revised, /REVISED QUOTATION · V2/);
  assert.match(revised, /₹48,000/);
  assert.doesNotMatch(revised, /55,000/);
});

test("Petal Stories replaces inherited Instagram details and preserves dashboard edits", () => {
  const parent = withStudio(false, () => resolveSection("contact", null));
  assert.equal(parent.instagramHandle, "@roselanes_by_jeev");
  withStudio(true, () => {
    for (const saved of [null, parent]) {
      const contact = resolveSection("contact", saved);
      assert.equal(contact.instagramUrl, "https://www.instagram.com/_petal_stories__/");
      assert.equal(contact.instagramHandle, "@_petal_stories__");
    }
    const custom = { ...parent, instagramUrl: "https://www.instagram.com/custom/", instagramHandle: "@custom" };
    assert.equal(resolveSection("contact", custom).instagramHandle, "@custom");
    assert.equal(resolveSection("contact", custom).instagramUrl, custom.instagramUrl);
  });
});

test("contact directions accept map links and remain optional for existing studios", () => {
  for (const petal of [true, false]) withStudio(petal, () => {
    const contact = resolveSection("contact", null);
    assert.equal(contact.directionsUrl, "");
    for (const directionsUrl of [
      "https://maps.app.goo.gl/example",
      "https://www.google.com/maps/place/Hyderabad",
      "https://maps.apple.com/?daddr=Hyderabad",
    ]) {
      assert.equal(resolveSection("contact", { ...contact, directionsUrl }).directionsUrl, directionsUrl);
    }
    for (const directionsUrl of ["javascript:void(0)", "https://maps.apple.com.example.org/", "https://google.com/search"]) {
      assert.equal(parseSection("contact", { ...contact, directionsUrl }).ok, false);
    }
  });
});

test("calendar extensions keep local time and clamp month ends",()=>{
  const {extendDate,localDateTime}=load("@/lib/gallery-expiration.ts");
  assert.equal(localDateTime(extendDate(new Date(2028,0,31,12,5),1)),"2028-02-29T12:05");
  assert.equal(localDateTime(extendDate(new Date(2028,1,29,14,30),12)),"2029-02-28T14:30");
});

test("Awaiting Client emails render the edited amount and every selected deliverable", () => {
  const {newQuotation,ceremonyPackage,validateQuotation}=load("@/lib/quotation-draft.ts");
  const {quotationEmail}=load("@/lib/quotation-email.ts");
  const request={
    name:"Mira & Dev",events:[{label:"Haldi",date:"12 December",venue:"Studio",services:[{name:"Photography",qty:1}]}],addOns:[]
  };
  withStudio(true,()=>{
    const initial=newQuotation(true,null);
    assert.ok(validateQuotation(initial));
    const draft={...initial,price:65000,deliverables:ceremonyPackage()};
    assert.equal(validateQuotation(draft),"");
    assert.equal(draft.deliverables.length,6);
    const html=quotationEmail(request,draft);
    assert.match(html,/₹65,000/);
    assert.match(html,/Mira &amp; Dev/);
    assert.match(html,/petalstories\/logo-email.png/);
    assert.match(html,/Terms and Conditions/);
    assert.doesNotMatch(html,/Family portraits|2 Print Albums|Roselanes by Jeev|previous quotation|follow-up/i);
    for(const item of draft.deliverables)assert.ok(html.includes(item.details));
    const edit={...draft,price:60000,introduction:"New price <today>",deliverables:draft.deliverables.slice(0,2)};
    const updated=quotationEmail(request,edit);
    assert.match(updated,/₹60,000/);
    assert.match(updated,/New price &lt;today&gt;/);
    assert.doesNotMatch(updated,/₹65,000|Cinematic short film|One photo album/);
    assert.ok(validateQuotation({...draft,subject:"hi\nBcc: bad"}));
    assert.ok(validateQuotation({...draft,deliverables:[]}));
    assert.ok(validateQuotation({...draft,price:10.4}));
    assert.ok(!JSON.stringify(newQuotation(true,null)).includes("Haldi"));
  });
  withStudio(false,()=>{
    const draft=newQuotation(false,95000);
    assert.equal(validateQuotation(draft),"");
    const html=quotationEmail(request,draft);
    assert.match(html,/Roselanes by Jeev/);
    assert.match(html,/Cinematic Film/);
    assert.match(html,/Travel Expenses/);
    assert.doesNotMatch(html,/Petal Stories/);
  });
});

test("Preview preloads the ceremony package for Petal Stories and preserves negotiated drafts", () => {
  const { quotationForRequest, newQuotation, ceremonyPackage, validateQuotation } = load("@/lib/quotation-draft.ts");
  const { quotationEmail } = load("@/lib/quotation-email.ts");
  const quote = {
    name: "Client", price: null, confirmationSentAt: new Date(), message: null, addOns: [],
    events: [{ label: "Family", date: "", venue: "", services: [] }],
  };
  withStudio(true, () => {
    const { draft, suggested } = quotationForRequest(true, quote);
    assert.equal(suggested, true);
    assert.deepEqual(draft.deliverables, ceremonyPackage());
    assert.equal(validateQuotation(draft, "preview"), "");
    assert.ok(validateQuotation(draft, "send"));
    const html = quotationEmail(quote, draft);
    assert.match(html, /Amount pending/);
    assert.doesNotMatch(html, /₹0|Family portraits/);
    for (const item of draft.deliverables) assert.ok(html.includes(item.details));

    const first = { ...quote, confirmationSentAt: null };
    assert.equal(quotationForRequest(true, first).suggested, false);
    assert.equal(quotationForRequest(true, { ...first, message: "HALDI & Half-Saree" }).suggested, true);
    assert.equal(quotationForRequest(true, { ...quote, events: [{label: "Newborn"}] }).suggested, false);
    const old = { ...newQuotation(true, 61000), subject: "Our offer" };
    assert.deepEqual(quotationForRequest(true, quote, old), {draft: old, suggested: false});
    old.deliverables[0].details = "Family portraits as agreed for your session.";
    const updated = quotationForRequest(true, quote, old);
    assert.deepEqual(updated.draft, { ...old, deliverables: ceremonyPackage() });
    const negotiated = { ...updated.draft, deliverables: updated.draft.deliverables.slice(0, 2) };
    assert.deepEqual(quotationForRequest(true, quote, negotiated), {draft: negotiated, suggested: false});
  });
  assert.deepEqual(quotationForRequest(false, quote).draft, newQuotation(false, null));
});

test("Saving, negotiating and resending identical quotations preserve separate sent emails", () => {
  const { newQuotation } = load("@/lib/quotation-draft.ts");
  const { readQuotation, updateQuotation } = load("@/lib/quotation-history.ts");
  const now = new Date("2026-12-20T12:00:00Z");
  const request = { price: null, events: [], message: null, confirmationSentAt: null };
  for (const petal of [true, false]) {
    const draft = newQuotation(petal, 65000);
    const message = { subject: draft.subject, to: ["client@example.invalid"] };
    const first = updateQuotation([], draft, "save", now);
    assert.equal(first.history.length, 0);
    assert.equal(first.savedAt, now.toISOString());
    const sent = updateQuotation(first.history, draft, "mail1", now, message);
    const again = updateQuotation(sent.history, draft, "mail2", now, message);
    assert.equal(sent.history.length, 1);
    assert.equal(again.savedAt, null);
    assert.deepEqual(again.history.map(item => item.id), ["mail2", "mail1"]);
    const changed = { ...draft, price: 58500, subject: "Your package" };
    const saved = updateQuotation(again.history, changed, "save2", now);
    const restored = readQuotation(petal, request, {data: saved, updatedAt: now});
    assert.deepEqual(restored.draft, changed);
    assert.deepEqual(restored.history, again.history);
    const final = updateQuotation(restored.history, restored.draft, "mail3", now, {...message, subject:changed.subject});
    assert.deepEqual(final.history.map(item => item.price), [58500, 65000, 65000]);
    assert.deepEqual(final.history.map(item => item.subject), [changed.subject, draft.subject, draft.subject]);
    const previous = readQuotation(petal, request, {data: draft, updatedAt: now});
    assert.equal(previous.history[0].id, null);
    assert.equal(previous.history[0].price, draft.price);
    const old = readQuotation(petal, {...request, confirmationSentAt: now}, null);
    assert.equal(old.history[0].sentAt, now.toISOString());
    assert.equal(old.history[0].price, null);
  }
});

test("Petal quotation terms include one album, stay editable and leave saved emails alone", () => {
  const {newQuotation, ceremonyPackage, termSections} = load("@/lib/quotation-draft.ts");
  const {quotationEmail} = load("@/lib/quotation-email.ts");
  const {readQuotation, updateQuotation} = load("@/lib/quotation-history.ts");
  const now = new Date("2026-12-20T12:00:00Z");
  const request = {name:"Client", price:65000, events:[], addOns:[], message:null, confirmationSentAt:now};
  const draft = {...newQuotation(true, request.price), deliverables:ceremonyPackage()};
  const sections = termSections(draft.terms);
  assert.deepEqual(sections.map(s => s.split("\n")[0]), [
    "Travel Expenses", "Change of Plans", "Event timings", "1 Print Album (25 sheets)",
    "HDDs", "Food & Dining Coverage", "Cloud Expiry",
  ]);
  const html = withStudio(true, () => quotationEmail(request, draft));
  for (const heading of ["1 Print Album (25 sheets)", "Food &amp; Dining Coverage", "Cloud Expiry"]) {
    assert.equal(html.split(heading).length, 2);
  }
  assert.match(html,/One photo album/);
  assert.match(html,/₹10,000 for an extra album and ₹875 for each additional sheet/);
  assert.doesNotMatch(html,/2 Print Albums/);
  assert.match(newQuotation(false, null).terms,/2 Print Albums \(25 sheets in each album\)/);

  const blank = {...draft, terms:""};
  const legacy = {revision:"old",draft:blank,savedAt:null,history:[{
    id:"earlier",sentAt:now.toISOString(),price:65000,subject:blank.subject,to:["client@example.invalid"]
  }]};
  for (const old of [blank, legacy]) {
    const record = readQuotation(true, request, {data:old, updatedAt:now});
    assert.equal(record.draft.terms, draft.terms);
    assert.equal(record.draft.price, 65000);
  }
  assert.equal(legacy.draft.terms, "");
  assert.equal(readQuotation(true,request,{data:{...draft,terms:"Custom"},updatedAt:now}).draft.terms,"Custom");
  const saved = updateQuotation(legacy.history, blank, "saved", now);
  assert.equal(readQuotation(true,request,{data:saved,updatedAt:now}).draft.terms,"");
  assert.deepEqual(saved.history,legacy.history);
});

test("Both studios place selected add-ons after deliverables and before the terms", () => {
  const {newQuotation} = load("@/lib/quotation-draft.ts");
  const {quotationEmail} = load("@/lib/quotation-email.ts");
  for (const petal of [true,false]) withStudio(petal, () => {
    const draft = newQuotation(petal, 45000);
    const request = {name:"Client", events:[], addOns:[{name:"Prints & frames", qty:2}]};
    const html = quotationEmail(request,draft);
    const addOns = html.indexOf(">Add-ons</h2>");
    assert.ok(addOns > html.indexOf(draft.deliverables.at(-1).title));
    assert.ok(addOns < html.indexOf("Prints &amp; frames"));
    assert.ok(html.indexOf("Prints &amp; frames") < html.indexOf("Terms and Conditions"));
    assert.doesNotMatch(quotationEmail({...request,addOns:[]},draft),/>Add-ons</);
  });
});
