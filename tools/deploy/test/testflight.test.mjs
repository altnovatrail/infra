// tools/deploy/testflight.mjs against a stand-in for Apple's App Store Connect API on this machine,
// which keeps the builds it is sent and holds each token to the key: no network, no key of anyone's.
// Run by `just deploy-ios-test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildOf, client, keyOf, numberOf, ready, Refusal, SECRETS, send, tokenOf } from "../testflight.mjs";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "testflight.mjs");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "testflight-test-"));
const ipa = path.join(dir, "App.ipa");
const bytes = crypto.randomBytes(2500);
fs.writeFileSync(ipa, bytes);

const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const env = { APP_STORE_CONNECT_KEY: `${pem}\n`, APP_STORE_CONNECT_KEY_ID: "SYNTH00000", APP_STORE_CONNECT_ISSUER_ID: "00000000-0000-4000-8000-000000000000" };
const credentials = keyOf(env);

// What the stand-in holds and how it answers: a test changes it.
let apple;
let server;
let api;
beforeEach(() => {
  apple = {
    apps: [{ id: "app1", bundleId: "org.example.novatrail.dev" }, { id: "app2", bundleId: "org.example.novatrail" }],
    groups: [{ id: "g-out", isInternalGroup: false }, { id: "g-all", isInternalGroup: true, hasAccessToAllBuilds: true }],
    uploads: [], // { id, version, number, state, errors, warnings, processing }
    // The states a build goes through, one a read of it, the last for good.
    course: [{ state: "PROCESSING" }, { state: "COMPLETE", processing: "PROCESSING" }, { state: "COMPLETE", processing: "VALID" }],
    beta: "READY_FOR_BETA_TESTING",
    parts: 2,
    refuse: {}, // "<METHOD> <path's start>" → [status, …], one a call
    calls: [],
    parted: new Map(),
    given: [],
    committed: null,
  };
});

const errorBody = (code, detail) => ({ errors: [{ status: "0", code, title: "A title", detail }] });

function answer(method, url, body, headers) {
  const at = url.pathname;
  apple.calls.push(`${method} ${at}`);
  for (const [what, statuses] of Object.entries(apple.refuse)) {
    if (`${method} ${at}`.startsWith(what) && statuses.length) return [statuses.shift(), errorBody("SOME.ERROR", "in Apple's words")];
  }
  if (at.startsWith("/parts/")) {
    assert.equal(headers.authorization, undefined, "the key's token goes to the API alone");
    assert.equal(headers["x-part"], at.slice(7));
    apple.parted.set(Number(at.slice(7)), body);
    return [200, null];
  }
  const [head, payload, signature] = (headers.authorization ?? "").replace("Bearer ", "").split(".");
  if (!crypto.verify("sha256", Buffer.from(`${head}.${payload}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature ?? "", "base64url"))) return [401, errorBody("NOT_AUTHORIZED", "Provide a properly configured token.")];
  const json = body.length ? JSON.parse(body) : null;
  const upload = (one) => ({ type: "buildUploads", id: one.id, attributes: { state: { state: one.state, errors: one.errors ?? [], warnings: one.warnings ?? [] } } });
  if (method === "GET" && at === "/v1/apps") {
    return [200, { data: apple.apps.filter((app) => app.bundleId.startsWith(url.searchParams.get("filter[bundleId]"))).map((app) => ({ type: "apps", id: app.id, attributes: { bundleId: app.bundleId } })) }];
  }
  if (method === "GET" && at === "/v1/apps/app2/betaGroups") return [200, { data: apple.groups.map(({ id, ...attributes }) => ({ type: "betaGroups", id, attributes })) }];
  if (method === "GET" && at === "/v1/apps/app2/buildUploads") {
    const [version, number] = ["filter[cfBundleShortVersionString]", "filter[cfBundleVersion]"].map((name) => url.searchParams.get(name));
    return [200, { data: apple.uploads.filter((one) => one.version === version && one.number === number).map(upload) }];
  }
  if (method === "POST" && at === "/v1/buildUploads") {
    const { cfBundleShortVersionString: version, cfBundleVersion: number, platform } = json.data.attributes;
    assert.equal(platform, "IOS");
    assert.deepEqual(json.data.relationships.app.data, { type: "apps", id: "app2" });
    const made = { id: `u${apple.uploads.length + 1}`, version, number, state: "AWAITING_UPLOAD" };
    apple.uploads.push(made);
    return [201, { data: upload(made) }];
  }
  if (method === "POST" && at === "/v1/buildUploadFiles") {
    const { assetType, fileName, fileSize, uti } = json.data.attributes;
    assert.deepEqual([assetType, fileName, uti], ["ASSET", "App.ipa", "com.apple.ipa"]);
    const size = Math.ceil(fileSize / apple.parts);
    const uploadOperations = Array.from({ length: apple.parts }, (_, i) => ({
      method: "PUT", url: `${api}/parts/${i}?signature=not-for-a-log`, offset: i * size, length: Math.min(size, fileSize - i * size), requestHeaders: [{ name: "X-Part", value: String(i) }],
    }));
    if (apple.short) uploadOperations.pop();
    return [201, { data: { type: "buildUploadFiles", id: `f-${json.data.relationships.buildUpload.data.id}`, attributes: { uploadOperations } } }];
  }
  if (method === "PATCH" && at.startsWith("/v1/buildUploadFiles/f-")) {
    assert.deepEqual(json.data.attributes, { uploaded: true });
    apple.committed = Buffer.concat([...apple.parted.entries()].sort(([a], [b]) => a - b).map(([, part]) => part));
    Object.assign(apple.uploads.find((one) => `f-${one.id}` === json.data.id), { state: "PROCESSING" });
    return [200, { data: {} }];
  }
  const one = apple.uploads.find(({ id }) => at === `/v1/buildUploads/${id}`);
  if (one && method === "DELETE") {
    apple.uploads.splice(apple.uploads.indexOf(one), 1);
    return [204, null];
  }
  if (one && method === "GET") {
    const now = apple.course.length > 1 ? apple.course.shift() : apple.course[0];
    Object.assign(one, now);
    return [200, { data: upload(one), included: now.processing ? [{ type: "builds", id: "b1", attributes: { processingState: now.processing, expirationDate: "2027-03-30T10:00:00-07:00" } }] : [] }];
  }
  if (method === "GET" && at === "/v1/builds/b1/buildBetaDetail") return [200, { data: { attributes: { internalBuildState: apple.beta } } }];
  const group = /^\/v1\/betaGroups\/([^/]+)\/relationships\/builds$/.exec(at);
  if (method === "POST" && group) {
    apple.given.push([group[1], json.data]);
    return [204, null];
  }
  return [404, errorBody("NOT_FOUND", `${method} ${at}`)];
}

before(async () => {
  server = http.createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      let status;
      let body;
      try {
        [status, body] = answer(request.method, new URL(request.url, api), Buffer.concat(chunks), request.headers);
      } catch (error) {
        [status, body] = [418, errorBody("STAND_IN", error.message)];
      }
      response.writeHead(status).end(body ? JSON.stringify(body) : undefined);
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  api = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function sending(options = {}) {
  const lines = [];
  const slept = [];
  const run = send({ bundleId: "org.example.novatrail", version: "0.2.0", number: "57", ipa, credentials, api, sleep: async (ms) => slept.push(ms), say: (line) => lines.push(line), ...options });
  const refused = await run.then(() => null, (error) => error);
  if (refused && !(refused instanceof Refusal)) throw refused;
  return { lines, slept, refused: refused?.message ?? null, text: [...lines, refused?.message ?? ""].join("\n") };
}

test("a build goes to Apple in the parts it asks for, is waited for, and is open to the internal testers", async () => {
  const r = await sending();
  assert.equal(r.refused, null);
  assert.ok(apple.committed.equals(bytes), "every byte, in its place");
  assert.deepEqual(r.lines, [
    "App Store Connect takes the key; the app is there, with 1 internal group",
    "2500 bytes sent in 2 parts",
    "build 57 is with Apple, which processes it now",
    "build 57 of 0.2.0 is in TestFlight for the internal testers, and opens until 2027-03-30",
  ]);
  assert.deepEqual(r.slept, [30_000, 30_000]);
  assert.deepEqual(apple.given, [], "a group with every build by itself is given none");
  assert.doesNotMatch(r.text, /not-for-a-log|SYNTH|g-all/);
});

test("a group that takes no build by itself is given this one, and a group from outside none", async () => {
  apple.groups.push({ id: "g-some", isInternalGroup: true, hasAccessToAllBuilds: false });
  assert.equal((await sending()).refused, null);
  assert.deepEqual(apple.given, [["g-some", [{ type: "builds", id: "b1" }]]]);
});

test("a job run again sends no second build of the number: one with Apple is waited for", async () => {
  for (const state of ["PROCESSING", "COMPLETE"]) {
    apple.uploads = [{ id: "u1", version: "0.2.0", number: "57", state }];
    apple.course = [{ state: "COMPLETE", processing: "VALID" }];
    apple.calls = [];
    const r = await sending();
    assert.equal(r.refused, null, state);
    assert.match(r.text, /build 57 of 0\.2\.0 was sent before: it is not sent again/);
    assert.deepEqual(apple.calls.filter((call) => !call.startsWith("GET")), [], state);
  }
});

test("a sending cut short is taken away and done anew; a build Apple refused is sent again under its number", async () => {
  apple.uploads = [{ id: "u1", version: "0.2.0", number: "57", state: "AWAITING_UPLOAD" }, { id: "u0", version: "0.2.0", number: "56", state: "COMPLETE" }];
  assert.equal((await sending()).refused, null);
  assert.ok(apple.calls.includes("DELETE /v1/buildUploads/u1"));
  assert.ok(apple.calls.includes("POST /v1/buildUploads"));

  apple.uploads = [{ id: "u7", version: "0.2.0", number: "57", state: "FAILED", errors: [{ code: "90062", description: "a word of Apple's" }] }];
  apple.calls = [];
  const r = await sending();
  assert.equal(r.refused, null);
  assert.match(r.text, /was refused before \(90062: a word of Apple's\): it is sent anew under its number/);
  assert.ok(!apple.calls.some((call) => call.startsWith("DELETE")));
});

test("what Apple finds wrong with a build is a refusal in its words", async (t) => {
  for (const [name, change, why] of [
    ["the file", () => (apple.course = [{ state: "PROCESSING" }, { state: "FAILED", errors: [{ code: "91053", description: "Invalid privacy manifest" }, { code: "90161", description: "Invalid Provisioning Profile" }] }]), /^Apple refused build 57: 91053: Invalid privacy manifest; 90161: Invalid Provisioning Profile$/],
    ["the file, with no word", () => (apple.course = [{ state: "FAILED" }]), /^Apple refused build 57: with no word why/],
    ["the build made of it", () => (apple.course = [{ state: "COMPLETE", processing: "INVALID" }]), /^Apple calls build 57 INVALID$/],
    ["its answer on encryption", () => (apple.beta = "MISSING_EXPORT_COMPLIANCE"), /^Apple gives build 57 to no tester: MISSING_EXPORT_COMPLIANCE$/],
  ]) {
    await t.test(name, async () => {
      change();
      assert.match((await sending()).refused ?? "", why);
    });
  }
});

test("a warning of Apple's is said, and stops nothing", async () => {
  apple.course = [{ state: "COMPLETE", processing: "VALID", warnings: [{ code: "90000", description: "soon" }] }];
  const r = await sending();
  assert.equal(r.refused, null);
  assert.match(r.text, /WARNING: Apple took build 57 and says: 90000: soon/);
});

test("the wait ends, and says that another run of the job goes on with it", async () => {
  apple.course = [{ state: "PROCESSING" }];
  const r = await sending({ every: 10, limit: 30 });
  assert.match(r.refused, /Apple still processes build 57 after 0 minutes\. Nothing is lost: run the job again/);
  assert.deepEqual(r.slept, [10, 10, 10]);
});

test("no app, no internal group, or a key Apple does not take is said before anything is sent", async (t) => {
  for (const [name, change, why, options] of [
    ["no app of the whole ID", () => (apple.apps = [apple.apps[0]]), /shows the key no app of the Bundle ID org\.example\.novatrail/],
    ["no internal group", () => (apple.groups = [{ id: "g", isInternalGroup: false }]), /no internal group of testers/],
    ["another key", () => {}, /does not take the key, asked for the app: .*NOT_AUTHORIZED: Provide a properly configured token/, { credentials: { ...credentials, key: crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey } }],
    ["a role too low", () => (apple.refuse = { "GET /v1/apps": [403] }), /does not let the key do the app: a team key of the role Developer/],
    ["another refusal", () => (apple.refuse = { "GET /v1/apps": [400] }), /answered 400 for the app: SOME\.ERROR: in Apple's words/],
  ]) {
    await t.test(name, async () => {
      change();
      assert.match((await sending(options)).refused ?? "", why);
      assert.deepEqual(apple.calls.filter((call) => !call.startsWith("GET")), []);
    });
  }
});

test("an internal group whose testers send screenshots out of the app is warned of", async () => {
  apple.groups[1].feedbackEnabled = true;
  const lines = [];
  await ready(client(credentials, { api }), "org.example.novatrail", (line) => lines.push(line));
  assert.match(lines[0], /^WARNING: an internal group sends screenshots/);
});

test("a read and a part are tried again where that may help; what makes something at Apple's is not", async () => {
  apple.refuse = { "GET /v1/apps": [503, 429], "PUT /parts/1": [500] };
  const r = await sending();
  assert.equal(r.refused, null);
  assert.ok(apple.committed.equals(bytes));
  assert.deepEqual(r.slept.slice(0, 3), [5000, 10_000, 5000]);

  apple.refuse = { "POST /v1/buildUploads": [500] };
  apple.uploads = [];
  assert.match((await sending()).refused, /answered 500 for a new build/);

  apple.refuse = { "PUT /parts/0": [403] };
  apple.uploads = [];
  const refused = await sending();
  assert.match(refused.refused, /the sending of the app's file was answered 403; run the job again/);
  assert.doesNotMatch(refused.text, /not-for-a-log/);

  apple.refuse = {};
  apple.uploads = [];
  apple.short = true;
  assert.match((await sending()).refused, /asks for 1250 bytes of the 2500/);
  assert.match((await sending({ api: "http://127.0.0.1:1" })).refused, /cannot be reached for the app/);
});

test("the token: what Apple asks for, for less than its 20 minutes, and a new one before it ends", async () => {
  const [head, payload] = tokenOf(credentials, 1000).split(".").map((part) => { try { return JSON.parse(Buffer.from(part, "base64url")); } catch { return null; } });
  assert.deepEqual(head, { alg: "ES256", kid: "SYNTH00000", typ: "JWT" });
  assert.deepEqual(payload, { iss: env.APP_STORE_CONNECT_ISSUER_ID, iat: 1000, exp: 1900, aud: "appstoreconnect-v1" });

  let now = 1000;
  const seen = new Set();
  const real = globalThis.fetch;
  globalThis.fetch = (url, options) => { seen.add(options.headers.Authorization); return real(url, options); };
  try {
    const call = client(credentials, { api, now: () => now });
    for (now of [1000, 1599, 1601]) await call("GET", "/v1/apps?filter[bundleId]=org", { what: "the app" });
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(seen.size, 2);
});

test("the key's secrets: each missing one by its name, and nothing of a wrong one", () => {
  assert.throws(() => keyOf({ APP_STORE_CONNECT_KEY_ID: " " }), new RegExp(`no ${SECRETS.join(", ")}: the secrets of the environment`));
  assert.throws(() => keyOf({ ...env, APP_STORE_CONNECT_KEY: "a-wrong-secret" }), (error) => error instanceof Refusal && /is not a private key/.test(error.message) && !error.message.includes("a-wrong-secret"));
  const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
  assert.throws(() => keyOf({ ...env, APP_STORE_CONNECT_KEY: rsa }), /not a key of App Store Connect/);
});

test("the command line: the build's file, the number of a run, and the refusals", () => {
  const file = path.join(dir, "build.json");
  fs.writeFileSync(file, JSON.stringify({ release: "v0.2.0", bundleId: "org.example.novatrail" }));
  assert.equal(buildOf(file).version, "0.2.0");
  assert.throws(() => buildOf(path.join(dir, "none.json")), /cannot be read/);
  fs.writeFileSync(path.join(dir, "odd.json"), "{}");
  assert.throws(() => buildOf(path.join(dir, "odd.json")), /names no release/);
  for (const odd of [undefined, "", "0", "07", "1.2", "x"]) assert.throws(() => numberOf(odd), /is no number of a build/);
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: {} });
  assert.match(run().stderr, /^testflight: usage: /);
  const none = run("check", file);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /^testflight: no APP_STORE_CONNECT_KEY, /);
  assert.match(run("send", file, "x", ipa).stderr, /is no number of a build/);
});
