// app: the release of app's build on Firebase Hosting by the list, in the steps below, through
// Hosting's REST API (hosting.mjs).
//
//   node tools/deploy/app.mjs release <outputs.json> [<deploy dir>]
//   node tools/deploy/app.mjs check <outputs.json> [<deploy dir>]
//
// <outputs.json> is what `tofu output -json` prints after the apply: the site and its address are
// read from it. <deploy dir> is deploy/ by default. HOSTING_ACCESS_TOKEN is an OAuth access token
// of the identity that publishes, hosting-publish; the recipes of the justfile take it from gcloud.
//
// release:
//   1. production/deployment.json, of the sha256 the list names;
//   2. the archive of the list's build, through check.mjs's releaseFile — the sha256 and
//      release-verify again, so that what reaches production is the file verified — unpacked,
//      and deployment.json by spec's reading at the site's origin and by the build's
//      deployment.schema.json, of the version of spec's deployment configuration at the submodule;
//      then its api, which must be the configuration's api_origin, with api's service there: a
//      build released before the service would call an api that is not there; and its widgets,
//      which must be the origin of the configuration's widgets_url, the site widgets.mjs releases
//      the bundles on;
//   3. the build before, by the message of the live channel's release: none, and this is the first
//      release; a message not of this script's, and the release is refused; otherwise that build's
//      archive, through releaseFile too, and its assets/ into the folder, which keep a page loaded
//      before the release working. The build before is the one released, or, when the list's
//      build is the one released already, the one whose assets that release kept: a release of the
//      same build again keeps what the first kept;
//   4. deployment.json into the folder;
//   5. a version of the folder with its configuration — the headers and the rewrite of
//      servingConfig — its files uploaded, finalized and released, with the message that names the
//      build;
//   6. check, in rounds until the site answers as the release has it or the rounds are out.
// check: what the site answers, against the list's build, in one round.
//
// Each line of release and check goes to the log as it is said, so that the rounds of the check
// are seen while it waits and a refusal comes after what was done before it, and is returned too.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleepFor } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { buildCsp, buildFiles, deploymentHolds, deploymentOfTheList, readDeployment, readJson, readList, Refusal, releaseFile, ROOT, unpackBuild } from "../deploy-check/check.mjs";
import { client, HOSTING_API, inRounds, publish, ROUND_EVERY, ROUNDS, ROUNDS_FOR, sayer, siteOf } from "./hosting.mjs";

export { HOSTING_API, ROUND_EVERY, ROUNDS, ROUNDS_FOR };

// The live release's message, which says which build it is — the tag, the archive and its sha256,
// all three needed to verify a build again before its assets go into the next version — and, after
// "keeping", the build whose assets/ it kept, when it kept any.
const BUILD = "(v(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)) ([A-Za-z0-9][A-Za-z0-9._-]*\\.tar\\.gz) ([0-9a-f]{64})";
const MESSAGE = new RegExp(`^app ${BUILD}(?: keeping ${BUILD})?$`);

const named = (build) => `${build.release} ${build.archive.name} ${build.archive.sha256}`;

export function releaseMessage(app, kept = null) {
  return `app ${named(app)}${kept ? ` keeping ${named(kept)}` : ""}`;
}

const same = (a, b) => a.release === b.release && a.archive.name === b.archive.name && a.archive.sha256 === b.archive.sha256;

// The configuration of a version. Two sets of paths that do not overlap, so that no header
// depends on which of two matching rules Hosting applies: outside /assets/** the CSP header and
// no-cache, since index.html and deployment.json change with every release and a path of the SPA
// is index.html; under /assets/**, whose names change with their content, immutable. Both get
// nosniff and HSTS, and nobody gets Cross-Origin-Opener-Policy: same-origin, which breaks the
// window of sign-in. The rewrite takes a path outside /assets/** that holds no file to
// index.html — Hosting rewrites only a path no file is at — so that a file of /assets/ that is gone
// is a 404, not the page. The paths are matched before the rewrite, by the path asked for.
export function servingConfig(csp) {
  const outside = "!/@(assets)/**";
  const both = { "X-Content-Type-Options": "nosniff", "Strict-Transport-Security": "max-age=31536000" };
  return {
    headers: [
      { glob: outside, headers: { ...both, "Content-Security-Policy": csp, "Cache-Control": "no-cache" } },
      { glob: "/assets/**", headers: { ...both, "Cache-Control": "public, max-age=31536000, immutable" } },
    ],
    rewrites: [{ glob: outside, path: "/index.html" }],
  };
}

// api's service, which the configuration makes once api_serving says so, and the address
// /deployment.json names, which must be the service's deterministic one, api_origin; and the
// widgets' domain it names, which must be the widgets' site the configuration makes, whose
// address is widgets_url.
function addressesHold(outputsFile, deploymentFile) {
  const outputs = readJson(outputsFile, "the configuration's outputs");
  if (typeof outputs?.api_service_url?.value !== "string") throw new Refusal("the configuration's outputs name no api_service_url: api has no service yet, and app goes only once it has");
  const origin = outputs?.api_origin?.value;
  if (typeof origin !== "string" || !origin) throw new Refusal("the configuration's outputs name no api_origin");
  const deployment = readDeployment(deploymentFile);
  if (deployment?.api !== origin) throw new Refusal(`production/deployment.json names api ${JSON.stringify(deployment?.api)}, not the service's address, ${origin}: the output api_origin`);
  const widgets = siteOf(outputsFile, { site: "widgets_site", url: "widgets_url" }).origin;
  if (deployment?.widgets !== widgets) throw new Refusal(`production/deployment.json names widgets ${JSON.stringify(deployment?.widgets)}, not the widgets' site's address, ${widgets}: the output widgets_url`);
}

// The list's block of app, the list held to its schema, and its deployment.json, of the sha256
// named and no larger than app reads: the same refusals as the check of a pull request.
function theList(deployDir) {
  const { app } = readList(path.join(deployDir, "production.json"));
  const deploymentFile = path.join(deployDir, "production", "deployment.json");
  deploymentOfTheList(app, deploymentFile);
  return { app, deploymentFile };
}

// The list's build, verified, unpacked, its deployment.json accepted by spec's reading at the
// site's origin and held to the build's schema, which is of spec's version, and its CSP header made.
async function theBuild(app, deploymentFile, origin, work, standIns) {
  const archive = await releaseFile("app", app.release, app.archive.name, app.archive.sha256, path.join(work, "new"), standIns);
  const build = unpackBuild(archive, app.archive.name, path.join(work, "new-build"));
  deploymentHolds(build, deploymentFile, origin);
  return { build, csp: buildCsp(build, deploymentFile) };
}

// The build the site serves now and the one whose assets its release kept, by the live release's
// message, or null when the site has no release.
async function released(call, site) {
  const live = await call("GET", `sites/${site}/channels/live`, { what: "the live channel" });
  if (!live.release) return null;
  const found = MESSAGE.exec(live.release.message ?? "");
  if (!found) {
    throw new Refusal(
      `the live release of ${site}, ${live.release.name ?? "unnamed"}, says ${JSON.stringify(live.release.message ?? "")}, and not which build it is: it was not made by this release, and its files cannot be verified to keep them`,
    );
  }
  const build = (at) => ({ release: found[at], archive: { name: found[at + 1], sha256: found[at + 2] } });
  return { build: build(1), kept: found[4] ? build(4) : null };
}

export async function release({ outputsFile, deployDir = path.join(ROOT, "deploy"), token, api = HOSTING_API, standIns = {}, fetchSite, sleep = sleepFor, log = () => {} } = {}) {
  const { site, url, origin } = siteOf(outputsFile);
  const { app, deploymentFile } = theList(deployDir);
  const call = client(api, token);
  const { lines, say } = sayer(log);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-app-"));
  try {
    const { build, csp } = await theBuild(app, deploymentFile, origin, work, standIns);
    addressesHold(outputsFile, deploymentFile);
    say(`app ${app.release}: ${app.archive.name} is verified and holds a build to release`);

    // The folder of the version: the new build, the assets of the one released, deployment.json.
    const files = new Map();
    const live = await released(call, site);
    const before = live && (same(live.build, app) ? live.kept : live.build);
    if (before) {
      const archive = await releaseFile("app", before.release, before.archive.name, before.archive.sha256, path.join(work, "old"), standIns);
      const old = unpackBuild(archive, before.archive.name, path.join(work, "old-build"));
      const kept = buildFiles(old).filter((file) => file.startsWith("assets/"));
      for (const file of kept) files.set(`/${file}`, path.join(old, file));
      say(`app ${before.release} came before: its ${kept.length} files of assets/ are kept`);
    } else if (live) {
      say(`app ${app.release} is released already, with no build before it kept: none is kept now either`);
    } else {
      say(`${site} has no release yet: this is the first, with no build before it`);
    }
    for (const file of buildFiles(build)) files.set(`/${file}`, path.join(build, file));
    files.set("/deployment.json", deploymentFile);

    const made = await publish({ call, site, files, config: servingConfig(csp), message: releaseMessage(app, before), say });
    say(`${made} released: app ${app.release}`);

    await answers({ url, build, deploymentFile, csp, fetchSite, rounds: ROUNDS, sleep, say });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return lines;
}

// What the site answers, against the build, in rounds (inRounds of hosting.mjs). Each round asks
// for index.html's bytes, with its headers, at / and at a path of the SPA; a file of assets/ with
// its own; a 404 for a file of /assets/ that is not there; deployment.json as app reads it; the
// build's NOTICE and LICENSE at /NOTICE and /LICENSE. The paths that hold no file are new each
// round.
async function answers({ url, build, deploymentFile, csp, fetchSite, rounds = 1, sleep = sleepFor, say }) {
  const asset = buildFiles(build).find((file) => file.startsWith("assets/"));
  const page = { status: 200, body: fs.readFileSync(path.join(build, "index.html")), of: "index.html", headers: { "content-security-policy": csp, "x-content-type-options": "nosniff", "cache-control": /no-cache/, "strict-transport-security": /max-age=\d+/ } };
  const file = { status: 200, body: fs.readFileSync(path.join(build, asset)), of: asset, headers: { "x-content-type-options": "nosniff", "cache-control": /immutable/ } };
  const deployment = { status: 200, body: fs.readFileSync(deploymentFile), of: "production/deployment.json", headers: { "content-type": /^application\/json/, "cache-control": /no-cache/ } };
  // A path outside /assets/**, with no extension: its type is sniffed unless nosniff holds it.
  const notice = (name) => ({ status: 200, body: fs.readFileSync(path.join(build, name)), of: `the build's ${name}`, headers: { "x-content-type-options": "nosniff", "cache-control": /no-cache/ } });
  const notices = [["/NOTICE", notice("NOTICE")], ["/LICENSE", notice("LICENSE")]];
  const wanted = () => {
    const random = crypto.randomBytes(6).toString("hex");
    return [["/", page], [`/lesson-${random}`, page], [`/${asset}`, file], [`/assets/gone-${random}.js`, { status: 404 }], ["/deployment.json", deployment], ...notices];
  };
  const passed = `the page at / and at a path of the SPA, ${asset}, a 404 under /assets/, deployment.json, NOTICE and LICENSE`;
  await inRounds({ url, wanted, passed, fetchSite, rounds, sleep, say });
}

export async function check({ outputsFile, deployDir = path.join(ROOT, "deploy"), standIns = {}, fetchSite, log = () => {} } = {}) {
  const { url, origin } = siteOf(outputsFile);
  const { app, deploymentFile } = theList(deployDir);
  const { lines, say } = sayer(log);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-app-"));
  try {
    const { build, csp } = await theBuild(app, deploymentFile, origin, work, standIns);
    await answers({ url, build, deploymentFile, csp, fetchSite, say });
    return lines;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

const USAGE = "usage: app release|check <outputs.json> [<deploy dir>]";

async function main(argv) {
  const [command, outputsFile, deployDir] = argv;
  if (!["release", "check"].includes(command) || !outputsFile || argv.length > 3) throw new Refusal(USAGE);
  const options = { outputsFile: path.resolve(outputsFile), deployDir: deployDir ? path.resolve(deployDir) : undefined, log: (line) => console.log(line) };
  await (command === "release" ? release({ ...options, token: process.env.HOSTING_ACCESS_TOKEN }) : check(options));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Refusal ? `app: ${error.message}` : error);
    process.exit(1);
  });
}
