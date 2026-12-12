// hosting: what the releases on Firebase Hosting share — app's build, tools/deploy/app.mjs, and the
// widgets' bundles, tools/deploy/widgets.mjs —: the site and its address as the configuration's
// outputs name them, the calls of Hosting's REST API that make a version of a folder's files,
// finalize it and release it, and the reading of the site after a release, in rounds. The REST API
// rather than the Firebase CLI: a release is five calls, and the CLI is a large program of
// somebody else's that asks for more than a release needs.

import crypto from "node:crypto";
import fs from "node:fs";
import { setTimeout as sleepFor } from "node:timers/promises";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { readJson, Refusal } from "../deploy-check/check.mjs";

export const HOSTING_API = "https://firebasehosting.googleapis.com/v1beta1";

// Files read, gzipped and uploaded at once, at most.
const PARALLEL = 8;

const gzip = promisify(zlib.gzip);

// The check after a release reads the site again until it answers as the release has it: for a
// while after a release Hosting's CDN still serves the version before — the old page, and a 404
// for a file the new version brought — for up to a minute. A round every 10 s, so that the site
// is read soon after it turns; rounds for 120 s, twice the lag seen, and a site still wrong then is
// wrong. One round is the first read and one 10 s after each round before, so the waits add up to
// 120 s. A read of the site that takes over 10 s is a wrong answer of its round, which reads every
// path at once: a round ends within READ_FOR, and the check within ROUNDS × READ_FOR + ROUNDS_FOR,
// 250 s.
export const ROUND_EVERY = 10_000;
export const ROUNDS_FOR = 120_000;
export const ROUNDS = 1 + ROUNDS_FOR / ROUND_EVERY;
export const READ_FOR = 10_000;

// "You can send a maximum of 1000 file hashes in each API request" (Firebase, Deploy to your site
// using the Hosting REST API).
const BATCH = 1000;

// Each of the items through work, at most PARALLEL at a time, in no order.
export async function inParallel(items, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

// The site the configuration's outputs name under the output `site`, and its address under `url`,
// with the origin a page of it is open at: Hosting serves a site over https only.
export function siteOf(outputsFile, { site = "hosting_site", url: urlName = "hosting_url" } = {}) {
  const outputs = readJson(outputsFile, "the configuration's outputs");
  const value = (name) => {
    const found = outputs?.[name]?.value;
    if (typeof found !== "string" || !found) throw new Refusal(`the configuration's outputs name no ${name}`);
    return found;
  };
  let url = value(urlName);
  while (url.endsWith("/")) url = url.slice(0, -1);
  let origin = null;
  try {
    origin = new URL(url).origin;
  } catch {
    // no URL: refused below
  }
  if (!origin?.startsWith("https://")) throw new Refusal(`the configuration's outputs name ${urlName} ${url}, which is no https URL`);
  return { site: value(site), url, origin };
}

export function client(api, token) {
  if (!token) throw new Refusal("HOSTING_ACCESS_TOKEN is not set: the release signs in as hosting-publish with an access token");
  return async (method, url, { json, body, what } = {}) => {
    const headers = { Authorization: `Bearer ${token}` };
    if (json !== undefined) headers["Content-Type"] = "application/json";
    if (body !== undefined) headers["Content-Type"] = "application/octet-stream";
    let response;
    try {
      response = await fetch(url.startsWith("http") ? url : `${api}/${url}`, { method, headers, body: json !== undefined ? JSON.stringify(json) : body });
    } catch (error) {
      throw new Refusal(`Hosting cannot be reached for ${what}: ${error.message}`);
    }
    const text = await response.text();
    if (!response.ok) throw new Refusal(`Hosting answered ${response.status} to ${what}: ${text.slice(0, 400)}`);
    // An upload answers with no JSON; every other call answers with it.
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return {};
    }
  };
}

// A line said goes into the log at once and into the lines returned.
export function sayer(log) {
  const lines = [];
  return {
    lines,
    say: (line) => {
      lines.push(line);
      log(line);
    },
  };
}

// One version of the site: `files`, a Map of each path on the site to the file on disk that goes
// there, under `config`, the headers and rewrites of the version, its files uploaded as far as
// Hosting asks for them, finalized and released with `message`. Gives the release's name.
export async function publish({ call, site, files, config, message, say }) {
  // Every file by the sha256 of its gzipped bytes, which is what Hosting names it by.
  const gzipped = new Map();
  const hashes = {};
  await inParallel([...files], async ([where, file]) => {
    const bytes = await gzip(await fs.promises.readFile(file), { level: 9 });
    const hash = crypto.createHash("sha256").update(bytes).digest("hex");
    hashes[where] = hash;
    gzipped.set(hash, bytes);
  });

  const version = await call("POST", `sites/${site}/versions`, { json: { config, labels: { "deployment-tool": "novatrail-infra" } }, what: "a new version" });
  if (!version.name) throw new Refusal("Hosting made a version and named none");
  const required = new Set();
  let uploadUrl = null;
  const paths = Object.keys(hashes).sort((a, b) => a.localeCompare(b));
  for (let i = 0; i < paths.length; i += BATCH) {
    const batch = Object.fromEntries(paths.slice(i, i + BATCH).map((where) => [where, hashes[where]]));
    const populated = await call("POST", `${version.name}:populateFiles`, { json: { files: batch }, what: `the files of ${version.name}` });
    for (const hash of populated.uploadRequiredHashes ?? []) required.add(hash);
    uploadUrl = populated.uploadUrl ?? uploadUrl;
  }
  if (required.size && !uploadUrl) throw new Refusal(`Hosting asked for ${required.size} files of ${version.name} and named nowhere to upload them`);
  for (const hash of required) if (!gzipped.has(hash)) throw new Refusal(`Hosting asked for a file of ${version.name} that is not in it: ${hash}`);
  await inParallel(required, (hash) => call("POST", `${uploadUrl}/${hash}`, { body: gzipped.get(hash), what: `the upload of ${hash}` }));
  say(`${version.name}: ${paths.length} files, ${required.size} of them uploaded`);
  await call("PATCH", `${version.name}?update_mask=status`, { json: { status: "FINALIZED" }, what: `the finalizing of ${version.name}` });
  const made = await call("POST", `sites/${site}/releases?versionName=${encodeURIComponent(version.name)}`, { json: { message }, what: `the release of ${version.name}` });
  return made.name ?? version.name;
}

// What the site at `url` answers, in rounds of all of it, ROUND_EVERY apart, until one finds
// nothing wrong: refused when the last of them still does, with what it found. `wanted` gives a
// round's paths, each with what it must answer — status, bytes, headers —, and is asked again each
// round, so that a path that holds no file can be new each round and no answer of a round before
// stands in for it. A round that finds something wrong before the last says its number and what is
// wrong; one that finds nothing says `passed`.
export async function inRounds({ url, wanted, passed, fetchSite = fetch, rounds = 1, sleep = sleepFor, say }) {
  for (let round = 1; ; round++) {
    const wrong = await wrongAnswers(url, fetchSite, wanted());
    if (!wrong.length) {
      say(`${url} answers as the release has it${round > 1 ? ` in round ${round} of ${rounds}` : ""}: ${passed}`);
      return;
    }
    if (round >= rounds) throw new Refusal(`${url} does not answer as the release has it:\n  ${wrong.join("\n  ")}`);
    say(`${url}, round ${round} of ${rounds}: not yet as the release has it, read again in ${ROUND_EVERY / 1000} s:\n  ${wrong.join("\n  ")}`);
    await sleep(ROUND_EVERY);
  }
}

// One round: every path of `wanted` read at once, each within READ_FOR, and held to what is
// wanted of it; what is wrong, in the order of `wanted`, every answer that is wrong said.
async function wrongAnswers(url, fetchSite, wanted) {
  const ask = async (where) => {
    try {
      const response = await fetchSite(`${url}${where}`, { redirect: "manual", headers: { "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(READ_FOR) });
      return { status: response.status, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
    } catch (error) {
      return { error };
    }
  };
  const got = await Promise.all(wanted.map(([where]) => ask(where)));
  const wrong = [];
  wanted.forEach(([where, want], at) => {
    const { error, status, headers, body } = got[at];
    if (error) return wrong.push(`${where} cannot be read: ${error.message}`);
    if (status !== want.status) return wrong.push(`${where} answered ${status}, not ${want.status}`);
    if (want.body && !body.equals(want.body)) wrong.push(`${where} answered other bytes than ${want.of}`);
    for (const [name, value] of Object.entries(want.headers ?? {})) {
      const header = headers.get(name);
      if (value instanceof RegExp ? !value.test(header ?? "") : header !== value) wrong.push(`${where} sent ${name}: ${header ?? "nothing"}, not ${value}`);
    }
    const opener = headers.get("cross-origin-opener-policy");
    if (opener && /same-origin(?!-)/.test(opener)) wrong.push(`${where} sent Cross-Origin-Opener-Policy: ${opener}, which breaks the window of sign-in`);
  });
  return wrong;
}
