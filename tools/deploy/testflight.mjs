// testflight: the signed app sent to TestFlight through Apple's App Store Connect API, on Node.js
// alone. The API rather than Xcode's altool: one key and one form of answers for the sending, for
// what Apple found wrong with the build and for the group that gets it, and a stand-in of it on this
// machine tests all of that.
//
//   node tools/deploy/testflight.mjs check <build.json>
//   node tools/deploy/testflight.mjs send <build.json> <number> <app.ipa>
//
// <build.json> is what ios.mjs wrote: the release and the Bundle ID. <number> is the number of the
// build, that of the workflow's run: it only grows, and a job run again keeps it. The key is a team
// key of App Store Connect of the role Developer, in APP_STORE_CONNECT_KEY, the text of its .p8 file,
// APP_STORE_CONNECT_KEY_ID and APP_STORE_CONNECT_ISSUER_ID.
//
// check: Apple takes the key, the app of the Bundle ID is there, and so is an internal group. Asked
//   before the build, which takes a Mac for minutes.
// send:
//   1. what check asks;
//   2. the build of this version and number, unless Apple has it already from an earlier attempt: a
//      build that is processed, or was, is not sent again; one that never came whole is taken away,
//      and one Apple refused may be sent under its number again;
//   3. the wait until Apple has processed it: what Apple found wrong is a refusal in Apple's words.
//      A wait that is too long is a failure too, and the job run again goes on waiting;
//   4. the internal groups that do not take every build by themselves get this one.
//
// No line it writes names a tester, a group, the team or an address a part is sent to.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleepFor } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export class Refusal extends Error {}

export const API = "https://api.appstoreconnect.apple.com";
export const SECRETS = ["APP_STORE_CONNECT_KEY", "APP_STORE_CONNECT_KEY_ID", "APP_STORE_CONNECT_ISSUER_ID"];

// Apple refuses a token that lives over 20 minutes; a new one is made well before this one ends.
const TOKEN_FOR = 15 * 60;
const TOKEN_LEFT = 5 * 60;
// A read, or a part sent, is tried again after a network's failure, a 429 or a 5xx.
const TRIES = 5;
const TRY_EVERY = 5_000;
const ANSWER_FOR = 60_000;
const PART_FOR = 10 * 60_000;
// Apple processes a build in minutes, by its own word for up to a day.
export const WAIT_EVERY = 30_000;
export const WAIT_FOR = 45 * 60_000;

const base64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

// The key out of the environment, or a refusal that names what is missing and shows nothing of it.
export function keyOf(env) {
  const missing = SECRETS.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Refusal(`no ${missing.join(", ")}: the secrets of the environment this job runs in, as SELF-HOSTING.md has them`);
  const [pem, id, issuer] = SECRETS.map((name) => env[name].trim());
  let key;
  try {
    key = crypto.createPrivateKey(pem);
  } catch {
    throw new Refusal("APP_STORE_CONNECT_KEY is not a private key: it is the whole text of the .p8 file, with its first and last lines");
  }
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw new Refusal("APP_STORE_CONNECT_KEY is not a key of App Store Connect, which is one of the curve P-256");
  return { key, id, issuer };
}

// The token of a request: a JWT the key signs, by ES256.
export function tokenOf({ key, id, issuer }, now) {
  const text = `${base64url({ alg: "ES256", kid: id, typ: "JWT" })}.${base64url({ iss: issuer, iat: now, exp: now + TOKEN_FOR, aud: "appstoreconnect-v1" })}`;
  return `${text}.${crypto.sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

// Apple's own words on a refusal: the code of each error and its detail.
function wordsOf(text) {
  try {
    const { errors } = JSON.parse(text);
    if (Array.isArray(errors) && errors.length) return errors.map((e) => `${e.code}: ${e.detail ?? e.title}`).join("; ");
  } catch {
    // Not the API's form: the text as it is.
  }
  return text.slice(0, 300);
}

const again = (status) => status === 429 || status >= 500;

// The calls of the API with a key: call(method, path, { what, body }) gives the JSON answered, or
// null when there is none.
export function client(credentials, { api = API, sleep = sleepFor, now = () => Math.floor(Date.now() / 1000) } = {}) {
  let token = null;
  let ends = 0;
  return async function call(method, at, { what, body }) {
    for (let tried = 1; ; tried++) {
      if (ends - now() < TOKEN_LEFT) [token, ends] = [tokenOf(credentials, now()), now() + TOKEN_FOR];
      const mayRepeat = method === "GET" && tried < TRIES;
      let response;
      let text;
      try {
        response = await fetch(`${api}${at}`, {
          method,
          headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(ANSWER_FOR),
        });
        text = await response.text();
      } catch (error) {
        if (!mayRepeat) throw new Refusal(`App Store Connect cannot be reached for ${what}: ${error.message}`);
        await sleep(TRY_EVERY * tried);
        continue;
      }
      if (response.ok) return text ? JSON.parse(text) : null;
      if (mayRepeat && again(response.status)) {
        await sleep(TRY_EVERY * tried);
        continue;
      }
      if (response.status === 401) throw new Refusal(`App Store Connect does not take the key, asked for ${what}: ${SECRETS.join(", ")} name one team key that is not revoked (${wordsOf(text)})`);
      if (response.status === 403) throw new Refusal(`App Store Connect does not let the key do ${what}: a team key of the role Developer does, once the account's agreements are accepted (${wordsOf(text)})`);
      throw new Refusal(`App Store Connect answered ${response.status} for ${what}: ${wordsOf(text)}`);
    }
  };
}

// The app of the Bundle ID and its internal groups, which are made by hand in App Store Connect.
export async function ready(call, bundleId, say) {
  const found = await call("GET", `/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&fields[apps]=bundleId&limit=200`, { what: "the app" });
  // The filter's own page does not say that it takes the whole ID alone.
  const app = (found.data ?? []).find((one) => one.attributes?.bundleId === bundleId);
  if (!app) throw new Refusal(`App Store Connect shows the key no app of the Bundle ID ${bundleId}: the app is made there once, by hand`);
  const all = await call("GET", `/v1/apps/${app.id}/betaGroups?fields[betaGroups]=isInternalGroup,hasAccessToAllBuilds,feedbackEnabled&limit=200`, { what: "the groups of testers" });
  const groups = (all.data ?? []).filter((group) => group.attributes?.isInternalGroup);
  if (!groups.length) throw new Refusal("the app has no internal group of testers in TestFlight, and a build would reach nobody: the group is made there once, by hand");
  if (groups.some((group) => group.attributes.feedbackEnabled === true)) {
    say("WARNING: an internal group sends screenshots and reports out of the app, and a screenshot may show a child's work: turn it off for the group in TestFlight, as the privacy policy says it is");
  }
  say(`App Store Connect takes the key; the app is there, with ${groups.length} internal ${groups.length === 1 ? "group" : "groups"}`);
  return { app: app.id, groups };
}

const details = (list) => (list ?? []).map((one) => `${one.code}: ${one.description}`).join("; ");

// A part of the file, by the address and the headers Apple names for it.
async function sendPart(operation, bytes, sleep) {
  const headers = Object.fromEntries((operation.requestHeaders ?? []).map(({ name, value }) => [name, value]));
  for (let tried = 1; ; tried++) {
    let why;
    let mayRepeat = tried < TRIES;
    try {
      const response = await fetch(operation.url, { method: operation.method, headers, body: bytes, signal: AbortSignal.timeout(PART_FOR) });
      await response.arrayBuffer();
      if (response.ok) return;
      why = `was answered ${response.status}`;
      mayRepeat &&= again(response.status);
    } catch (error) {
      why = `failed: ${error.message}`;
    }
    if (!mayRepeat) throw new Refusal(`the sending of the app's file ${why}; run the job again`);
    await sleep(TRY_EVERY * tried);
  }
}

// The build sent anew, in Apple's three steps: the upload and its file named, the parts, and the word
// that all of them are there. The ID of the upload.
async function upload(call, { app, version, number, ipa, sleep, say }) {
  const bytes = fs.readFileSync(ipa);
  const made = await call("POST", "/v1/buildUploads", {
    what: "a new build",
    body: { data: { type: "buildUploads", attributes: { cfBundleShortVersionString: version, cfBundleVersion: number, platform: "IOS" }, relationships: { app: { data: { type: "apps", id: app } } } } },
  });
  const id = made.data.id;
  const file = await call("POST", "/v1/buildUploadFiles", {
    what: "the place for the app's file",
    body: { data: { type: "buildUploadFiles", attributes: { assetType: "ASSET", fileName: path.basename(ipa), fileSize: bytes.length, uti: "com.apple.ipa" }, relationships: { buildUpload: { data: { type: "buildUploads", id } } } } },
  });
  const operations = file.data.attributes?.uploadOperations ?? [];
  const covered = operations.reduce((sum, { length }) => sum + length, 0);
  if (covered !== bytes.length) throw new Refusal(`App Store Connect asks for ${covered} bytes of the ${bytes.length} of the app's file`);
  for (const operation of operations) await sendPart(operation, bytes.subarray(operation.offset, operation.offset + operation.length), sleep);
  await call("PATCH", `/v1/buildUploadFiles/${file.data.id}`, { what: "the end of the sending", body: { data: { type: "buildUploadFiles", id: file.data.id, attributes: { uploaded: true } } } });
  say(`${bytes.length} bytes sent in ${operations.length} ${operations.length === 1 ? "part" : "parts"}`);
  return id;
}

// The upload of this version and number Apple has already, or null when it is to be sent.
async function sentBefore(call, { app, version, number, say }) {
  const query = `filter[cfBundleShortVersionString]=${encodeURIComponent(version)}&filter[cfBundleVersion]=${encodeURIComponent(number)}&filter[platform]=IOS&fields[buildUploads]=state&limit=200`;
  const { data = [] } = await call("GET", `/v1/apps/${app}/buildUploads?${query}`, { what: "the builds sent before" });
  const stateOf = (one) => one.attributes?.state?.state;
  const whole = data.find((one) => ["PROCESSING", "COMPLETE"].includes(stateOf(one)));
  if (whole) {
    say(`build ${number} of ${version} was sent before: it is not sent again`);
    return whole.id;
  }
  for (const one of data) {
    if (stateOf(one) === "FAILED") say(`build ${number} of ${version} was refused before (${details(one.attributes.state.errors) || "with no word why"}): it is sent anew under its number`);
    else await call("DELETE", `/v1/buildUploads/${one.id}`, { what: "the end of a sending cut short" });
  }
  return null;
}

// The build once Apple has processed it: its ID and the day TestFlight closes it.
async function processed(call, { id, number, sleep, say, every, limit }) {
  for (let waited = 0; ; waited += every) {
    const { data, included = [] } = await call("GET", `/v1/buildUploads/${id}?include=build&fields[buildUploads]=state,build&fields[builds]=processingState,expirationDate`, { what: "the state of the build" });
    const { state, errors, warnings } = data.attributes?.state ?? {};
    if (state === "FAILED") throw new Refusal(`Apple refused build ${number}: ${details(errors) || "with no word why; App Store Connect → the app → TestFlight → Build Uploads names it"}`);
    const build = included.find((one) => one.type === "builds");
    const processing = build?.attributes?.processingState;
    if (["FAILED", "INVALID"].includes(processing)) throw new Refusal(`Apple calls build ${number} ${processing}${errors?.length ? `: ${details(errors)}` : ""}`);
    if (state === "COMPLETE" && processing === "VALID") {
      if (warnings?.length) say(`WARNING: Apple took build ${number} and says: ${details(warnings)}`);
      return { build: build.id, until: build.attributes.expirationDate };
    }
    if (waited >= limit) throw new Refusal(`Apple still processes build ${number} after ${Math.round(limit / 60_000)} minutes. Nothing is lost: run the job again, it sends nothing anew and goes on waiting`);
    if (waited === 0) say(`build ${number} is with Apple, which processes it now`);
    await sleep(every);
  }
}

export async function send({ bundleId, version, number, ipa, credentials, api, now, sleep = sleepFor, say = () => {}, every = WAIT_EVERY, limit = WAIT_FOR }) {
  const call = client(credentials, { api, sleep, now });
  const { app, groups } = await ready(call, bundleId, say);
  const id = (await sentBefore(call, { app, version, number, say })) ?? (await upload(call, { app, version, number, ipa, sleep, say }));
  const { build, until } = await processed(call, { id, number, sleep, say, every, limit });
  const beta = await call("GET", `/v1/builds/${build}/buildBetaDetail?fields[buildBetaDetails]=internalBuildState`, { what: "whether testers may have the build" });
  const state = beta.data?.attributes?.internalBuildState;
  if (["MISSING_EXPORT_COMPLIANCE", "PROCESSING_EXCEPTION", "IN_EXPORT_COMPLIANCE_REVIEW", "EXPIRED"].includes(state)) throw new Refusal(`Apple gives build ${number} to no tester: ${state}`);
  for (const group of groups.filter((one) => !one.attributes.hasAccessToAllBuilds)) {
    await call("POST", `/v1/betaGroups/${group.id}/relationships/builds`, { what: "the build given to a group", body: { data: [{ type: "builds", id: build }] } });
  }
  say(`build ${number} of ${version} is in TestFlight for the internal testers${until ? `, and opens until ${until.slice(0, 10)}` : ""}`);
}

export function buildOf(file) {
  let build;
  try {
    build = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Refusal(`${file} cannot be read: ${error.message}`);
  }
  const version = /^v([0-9]+\.[0-9]+\.[0-9]+)$/.exec(build.release ?? "")?.[1];
  if (!version || typeof build.bundleId !== "string") throw new Refusal(`${file} names no release and no Bundle ID`);
  return { ...build, version };
}

// The number of a build, as a run of the workflow has it.
export function numberOf(text) {
  if (!/^[1-9][0-9]{0,8}$/.test(text ?? "")) throw new Refusal(`${JSON.stringify(text ?? null)} is no number of a build`);
  return text;
}

// On a runner a line of warning is an annotation of the run too.
export const sayer = (name) => (line) => {
  console.log(`${name}: ${line}`);
  if (process.env.GITHUB_ACTIONS === "true" && line.startsWith("WARNING: ")) console.log(`::warning::${line.slice("WARNING: ".length)}`);
};

const USAGE = "usage: testflight check <build.json> | testflight send <build.json> <number> <app.ipa>";

async function main([command, file, number, ipa, ...rest]) {
  const say = sayer("testflight");
  if (command === "check" && file && number === undefined) {
    const { bundleId } = buildOf(file);
    await ready(client(keyOf(process.env)), bundleId, say);
    return;
  }
  if (command !== "send" || !ipa || rest.length) throw new Refusal(USAGE);
  const { bundleId, version } = buildOf(file);
  await send({ bundleId, version, number: numberOf(number), ipa, credentials: keyOf(process.env), say });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Refusal ? `testflight: ${error.message}` : error);
    process.exit(1);
  });
}
