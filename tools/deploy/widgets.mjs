// widgets: the release of the widgets' bundles on the widgets' site of Firebase Hosting, the
// widgets' domain /deployment.json names, through Hosting's REST API (hosting.mjs).
//
//   node tools/deploy/widgets.mjs release <outputs.json> [<deploy dir>]
//   node tools/deploy/widgets.mjs check <outputs.json> [<deploy dir>]
//
// <outputs.json> is what `tofu output -json` prints after the apply: the site and its address are
// its widgets_site and widgets_url. <deploy dir> is deploy/ by default. HOSTING_ACCESS_TOKEN is an
// OAuth access token of the identity that publishes, hosting-publish, as for app's build.
//
// release:
//   1. the list's release of api, and its modules.json, read from api's repository at that tag: the
//      release of modules and the digest of its index, which api's binary pins — the packages a
//      learner's attempts are on;
//   2. the index, module-index.json of that release, accepted by spec's release-verify and of the
//      digest modules.json names;
//   3. each entry of the index whose bundles name any, withdrawn ones too: a host loads no withdrawn
//      bundle, and a bundle missing would shut a lesson. An entry that names no bundle pins no
//      widget, and its package is not read. Its archive, sha256-<hex>.tar.gz of the release the
//      entry names, accepted by release-verify and unpacked, held by the chain of digests from the
//      entry: the inventory of the package's digest, the device part's listing of the inventory's,
//      the listing's widgets the entry's bundles, and each kind's <kind>.html and <kind>.bundle.json
//      of the listing's digests; the bundle's file names the bundle's digest and its kind;
//   4. a version of the bundles alone, each at /packages/sha256-<hex>/device/widgets/<kind>.html,
//      the path of the bundle in the device part of the package that pins it, under its own headers
//      (servingConfig), finalized and released with the message that names the release of modules
//      and its index;
//   5. check, in rounds until the site answers as the release has it or the rounds are out.
// check: what the site answers, against the bundles of the list's api, in one round.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleepFor } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { readList, Refusal, ROOT, sha256, unpackArchive, verifiedFile } from "../deploy-check/check.mjs";
import { client, HOSTING_API, inRounds, publish, ROUNDS, sayer, siteOf } from "./hosting.mjs";

// Where api's repository gives a file at a tag, with no token.
export const API_FILES = "https://raw.githubusercontent.com/altnovatrail/api/refs/tags";

const TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DIGEST = /^sha256:([0-9a-f]{64})$/;
// A widget kind's name, as the widget protocol names one.
const KIND = /^[a-z][a-z0-9-]*$/;
// A hash source of a Content Security Policy for SHA-256, as a bundle's file names one.
const HASH_SOURCE = /^sha256-[A-Za-z0-9+/]{43}=$/;
// A pin is two short members: anything larger is no pin.
const PIN_LIMIT = 4096;

const OUTPUTS = { site: "widgets_site", url: "widgets_url" };

// The widget protocol's policy of a bundle, by the hash sources of its one script and its one look.
export function bundlePolicy({ script, style }) {
  return ["default-src 'none'", `script-src '${script}'`, `style-src '${style}'`, "base-uri 'none'", "form-action 'none'"].join("; ");
}

// The configuration of a version: each bundle's path under its own headers — its policy, nosniff,
// HSTS as app's site has it, and a cache of a year, immutable, since the path names the digest of
// the package that pins the bundle, and the package the bundle's. One rule a path, so that no
// header depends on which of two matching rules Hosting applies. No rewrite: every other path is
// Hosting's 404.
export function servingConfig(bundles) {
  return {
    headers: bundles.map((bundle) => ({
      glob: bundle.where,
      headers: {
        "Content-Security-Policy": bundle.policy,
        "X-Content-Type-Options": "nosniff",
        "Strict-Transport-Security": "max-age=31536000",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    })),
  };
}

export function releaseMessage(pin) {
  return `widgets modules ${pin.release} ${pin.index}`;
}

// modules.json of api at its tag, as api reads it: one object of release, a tag, and index, a
// digest, and nothing else. From api's repository on GitHub — or, for the tests, from apiFiles in
// its place, or a folder of <tag>/modules.json.
export async function modulesPin(tag, { pins, apiFiles = API_FILES } = {}) {
  let text;
  if (pins) {
    const file = path.join(pins, tag, "modules.json");
    if (!fs.existsSync(file)) throw new Refusal(`api ${tag} holds no modules.json`);
    text = fs.readFileSync(file, "utf8");
  } else {
    const url = `${apiFiles}/${encodeURIComponent(tag)}/modules.json`;
    let response;
    try {
      response = await fetch(url, { redirect: "follow" });
    } catch (error) {
      throw new Refusal(`${url} cannot be read: ${error.message}`);
    }
    if (!response.ok) throw new Refusal(`${url} answered ${response.status}`);
    text = await response.text();
  }
  if (text.length > PIN_LIMIT) throw new Refusal(`modules.json of api ${tag} is larger than a pin`);
  let pin;
  try {
    pin = JSON.parse(text);
  } catch (error) {
    throw new Refusal(`modules.json of api ${tag} is not JSON: ${error.message}`);
  }
  const keys = pin && typeof pin === "object" && !Array.isArray(pin) ? Object.keys(pin).sort((a, b) => a.localeCompare(b)) : [];
  if (keys.join() !== "index,release" || !TAG.test(pin.release) || !DIGEST.test(pin.index)) {
    throw new Refusal(`modules.json of api ${tag} is not a release of modules and the digest of its index: ${text.trim().slice(0, 200)}`);
  }
  return pin;
}

// What a file of the index or of a package is, as JSON, refused in the words of `what`.
function jsonOf(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Refusal(`${what} is not JSON: ${error.message}`);
  }
}

// A regular file under dir, or a refusal naming it.
function fileIn(dir, relative, what) {
  const file = path.join(dir, relative);
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) throw new Refusal(`${what} holds no ${relative}`);
  return file;
}

// The entries of the index that pin a bundle, read by their places, as a reader of any version of
// the format reads them: { module, version, digest, release, bundles }.
export function entriesWithBundles(index) {
  if (!index || typeof index.modules !== "object" || index.modules === null || Array.isArray(index.modules)) throw new Refusal("the index names no modules");
  const entries = [];
  for (const [module, versions] of Object.entries(index.modules)) {
    for (const [version, entry] of Object.entries(versions ?? {})) {
      if (!Array.isArray(entry?.bundles) || !entry.bundles.length) continue;
      const what = `the entry ${module} ${version} of the index`;
      if (!DIGEST.test(entry.package_digest ?? "")) throw new Refusal(`${what} names no package digest`);
      if (!TAG.test(entry.release ?? "")) throw new Refusal(`${what} names no release of modules`);
      if (!entry.bundles.every((bundle) => DIGEST.test(bundle))) throw new Refusal(`${what} names a bundle that is no digest`);
      entries.push({ module, version, digest: entry.package_digest, release: entry.release, bundles: entry.bundles });
    }
  }
  return entries;
}

// The bundles of one package, unpacked in dir, held by the chain of digests from its entry: each
// { where, file, policy } of its kinds.
export function bundlesOf(entry, dir) {
  const hex = DIGEST.exec(entry.digest)[1];
  const what = `the package ${entry.module} ${entry.version}, sha256-${hex}.tar.gz of modules ${entry.release},`;
  const inventoryFile = fileIn(dir, "inventory.json", what);
  if (sha256(inventoryFile) !== hex) throw new Refusal(`${what} holds an inventory.json not of the package's digest, ${entry.digest}`);
  const deviceDigest = jsonOf(inventoryFile, `${what} its inventory.json`)?.device_part?.digest;
  const listingFile = fileIn(dir, "device.json", what);
  if (`sha256:${sha256(listingFile)}` !== deviceDigest) throw new Refusal(`${what} holds a device.json not of the digest its inventory names, ${deviceDigest}`);
  const widgets = jsonOf(listingFile, `${what} its device.json`)?.widgets ?? {};
  const kinds = Object.keys(widgets).sort((a, b) => a.localeCompare(b));
  const unnamed = kinds.find((kind) => typeof widgets[kind]?.bundle?.digest !== "string");
  if (unnamed !== undefined) throw new Refusal(`${what} lists the kind ${JSON.stringify(unnamed)} with no digest of its bundle`);
  const listed = kinds.map((kind) => widgets[kind]?.bundle?.digest).sort((a, b) => a.localeCompare(b));
  const pinned = [...entry.bundles].sort((a, b) => a.localeCompare(b));
  if (listed.join() !== pinned.join()) throw new Refusal(`${what} lists the bundles ${listed.join(", ") || "none"} in its device part, and its entry of the index names ${pinned.join(", ")}`);
  return kinds.map((kind) => {
    if (!KIND.test(kind)) throw new Refusal(`${what} lists ${JSON.stringify(kind)}, which is no widget kind's name`);
    const bundleFile = fileIn(dir, `device/widgets/${kind}.html`, what);
    const fileOfIt = fileIn(dir, `device/widgets/${kind}.bundle.json`, what);
    if (`sha256:${sha256(bundleFile)}` !== widgets[kind].bundle.digest) throw new Refusal(`${what} holds a ${kind}.html not of the digest its listing names`);
    if (`sha256:${sha256(fileOfIt)}` !== widgets[kind].bundle_file?.digest) throw new Refusal(`${what} holds a ${kind}.bundle.json not of the digest its listing names`);
    const bundle = jsonOf(fileOfIt, `${what} its ${kind}.bundle.json`);
    if (bundle?.kind !== kind || bundle.digest !== widgets[kind].bundle.digest || !HASH_SOURCE.test(bundle.script ?? "") || !HASH_SOURCE.test(bundle.style ?? "")) {
      throw new Refusal(`${what} holds a ${kind}.bundle.json that does not name the kind ${kind}, its bundle's digest and the hash sources of its script and its look`);
    }
    return { where: `/packages/sha256-${hex}/device/widgets/${kind}.html`, file: bundleFile, policy: bundlePolicy(bundle) };
  });
}

// The bundles the list's api pins, verified and unpacked under work: { pin, bundles }, the bundles
// in the order of their paths.
async function theBundles(deployDir, work, standIns, say) {
  const { api } = readList(path.join(deployDir, "production.json"));
  const pin = await modulesPin(api.release, standIns);
  const index = await verifiedFile("modules", pin.release, "module-index.json", path.join(work, "index"), standIns);
  if (`sha256:${sha256(index)}` !== pin.index) throw new Refusal(`module-index.json of modules ${pin.release} is not of the digest modules.json of api ${api.release} names, ${pin.index}`);
  const entries = entriesWithBundles(jsonOf(index, `module-index.json of modules ${pin.release}`));
  const bundles = [];
  for (const entry of entries) {
    const name = `sha256-${DIGEST.exec(entry.digest)[1]}.tar.gz`;
    const archive = await verifiedFile("modules", entry.release, name, path.join(work, "archives"), standIns);
    bundles.push(...bundlesOf(entry, unpackArchive(archive, name, path.join(work, "packages", name))));
  }
  bundles.sort((a, b) => a.where.localeCompare(b.where));
  say(`api ${api.release} pins modules ${pin.release}: ${entries.length} of its packages pin ${bundles.length} bundles, each verified`);
  return { pin, bundles };
}

// What the site answers, against the bundles, in rounds (inRounds of hosting.mjs): each bundle's
// bytes under its headers, and a 404 at the root and at a path of a bundle of a package that is
// not there, new each round.
async function answers({ url, bundles, fetchSite, rounds = 1, sleep = sleepFor, say }) {
  const wanted = () => {
    const random = crypto.randomBytes(32).toString("hex");
    return [
      ...bundles.map((bundle) => [
        bundle.where,
        {
          status: 200,
          body: fs.readFileSync(bundle.file),
          of: "the bundle",
          headers: { "content-security-policy": bundle.policy, "x-content-type-options": "nosniff", "strict-transport-security": /max-age=\d+/, "cache-control": /immutable/, "content-type": /^text\/html/ },
        },
      ]),
      ["/", { status: 404 }],
      [`/packages/sha256-${random}/device/widgets/gone.html`, { status: 404 }],
    ];
  };
  await inRounds({ url, wanted, passed: `its ${bundles.length} bundles, each under its policy, and a 404 elsewhere`, fetchSite, rounds, sleep, say });
}

export async function release({ outputsFile, deployDir = path.join(ROOT, "deploy"), token, api = HOSTING_API, standIns = {}, fetchSite, sleep = sleepFor, log = () => {} } = {}) {
  const { site, url } = siteOf(outputsFile, OUTPUTS);
  const call = client(api, token);
  const { lines, say } = sayer(log);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-widgets-"));
  try {
    const { pin, bundles } = await theBundles(deployDir, work, standIns, say);
    const files = new Map(bundles.map((bundle) => [bundle.where, bundle.file]));
    const made = await publish({ call, site, files, config: servingConfig(bundles), message: releaseMessage(pin), say });
    say(`${made} released: the bundles of modules ${pin.release}`);
    await answers({ url, bundles, fetchSite, rounds: ROUNDS, sleep, say });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return lines;
}

export async function check({ outputsFile, deployDir = path.join(ROOT, "deploy"), standIns = {}, fetchSite, log = () => {} } = {}) {
  const { url } = siteOf(outputsFile, OUTPUTS);
  const { lines, say } = sayer(log);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-widgets-"));
  try {
    const { bundles } = await theBundles(deployDir, work, standIns, say);
    await answers({ url, bundles, fetchSite, say });
    return lines;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

const USAGE = "usage: widgets release|check <outputs.json> [<deploy dir>]";

async function main(argv) {
  const [command, outputsFile, deployDir] = argv;
  if (!["release", "check"].includes(command) || !outputsFile || argv.length > 3) throw new Refusal(USAGE);
  const options = { outputsFile: path.resolve(outputsFile), deployDir: deployDir ? path.resolve(deployDir) : undefined, log: (line) => console.log(line) };
  await (command === "release" ? release({ ...options, token: process.env.HOSTING_ACCESS_TOKEN }) : check(options));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Refusal ? `widgets: ${error.message}` : error);
    process.exit(1);
  });
}
