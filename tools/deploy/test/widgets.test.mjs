// The release of the widgets' bundles, tools/deploy/widgets.mjs, against the stand-in for
// Hosting's REST API, synthetic releases of modules with packages that pin bundles, api's
// modules.json from a folder, and a stand-in for release-verify: no network, no cloud. What the
// widgets' site answers after the release is a stand-in too, built to answer as the site that serves
// the release must, and broken one answer at a time. Run by `just deploy-widgets-test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { bundlePolicy, bundlesOf, check, entriesWithBundles, modulesPin, release, releaseMessage, servingConfig } from "../widgets.mjs";
import { hosting, hostingApi, releasedFiles } from "./hosting-stub.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, "..", "widgets.mjs");

const made = [];
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const digest = (bytes) => `sha256:${sha(bytes)}`;
const base64 = (text) => crypto.createHash("sha256").update(text).digest("base64");
const listed = (bytes) => ({ digest: digest(bytes), size: Buffer.byteLength(bytes) });

// A package as a release of modules lays it: its inventory, its listing of the device part and the
// files of each widget kind it pins. `kinds` names each kind with the text of its bundle;
// `fileOf` may change a bundle's file, or give its text, before every digest is taken, and `change` edits the folder
// before it is packed, past every digest.
function packageOf(dir, id, version, kinds, { fileOf = (file) => file, change } = {}) {
  const folder = fs.mkdtempSync(path.join(dir, "package-"));
  fs.mkdirSync(path.join(folder, "device", "widgets"), { recursive: true });
  const license = "Apache License, Version 2.0\n";
  fs.writeFileSync(path.join(folder, "device", "LICENSE"), license);
  const widgets = {};
  for (const [kind, text] of Object.entries(kinds)) {
    const html = `<!doctype html><style>${text}</style><script>${text}</script>`;
    const made = fileOf({ kind, kind_version: "1.0", protocol: "1.3", digest: digest(html), script: `sha256-${base64(`script ${text}`)}`, style: `sha256-${base64(`style ${text}`)}` });
    const bundleFile = typeof made === "string" ? made : JSON.stringify(made);
    const handles = JSON.stringify({ kind, handles: [] });
    fs.writeFileSync(path.join(folder, "device", "widgets", `${kind}.html`), html);
    fs.writeFileSync(path.join(folder, "device", "widgets", `${kind}.bundle.json`), bundleFile);
    fs.writeFileSync(path.join(folder, "device", "widgets", `${kind}.handles.json`), handles);
    widgets[kind] = { bundle: listed(html), bundle_file: listed(bundleFile), handles: listed(handles) };
  }
  const device = JSON.stringify({ license: listed(license), widgets });
  const server = JSON.stringify({ manifest: { id, version } });
  const inventory = JSON.stringify({ device_part: listed(device), id, module_format_version: "0.7", server_part: listed(server), version });
  fs.writeFileSync(path.join(folder, "device.json"), device);
  fs.writeFileSync(path.join(folder, "server.json"), server);
  fs.writeFileSync(path.join(folder, "inventory.json"), inventory);
  change?.(folder);
  return { folder, digest: digest(inventory), bundles: Object.values(widgets).map((w) => w.bundle.digest).sort((a, b) => a.localeCompare(b)) };
}

const outputsOf = (site, url) => JSON.stringify({ widgets_site: { value: site }, widgets_url: { value: url } });

// A deploy/ whose list names api v0.1.5, api's modules.json at that tag in a folder of pins, and a
// folder of releases of modules: v0.2.0 with a package of novatrail/cards 1.0.0, withdrawn since;
// v0.3.0 with its next version, a package of novatrail/sorting that pins the same bundle of cards
// and one of its own, a package that pins no bundle, and the index of every one of them.
// `kinds` replaces the kinds of a package, `fileOf` changes a bundle's file before its digests and
// `change` edits a package's folder before it is packed, each by the package's module and version;
// `edit` changes the index or the pin before they are written.
function world({ kinds: ownKinds = {}, fileOf = {}, change = {}, edit } = {}) {
  hosting.reset();
  hosting.site = "novatrail-test-0-widgets";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-widgets-test-"));
  made.push(dir);
  const releases = path.join(dir, "releases");
  const packages = {
    "novatrail/cards 1.0.0": { release: "v0.2.0", kinds: { cards: "cards one" }, withdrawn: "dangerous_bundle" },
    "novatrail/cards 1.1.0": { release: "v0.3.0", kinds: { cards: "cards two" } },
    "novatrail/sorting 1.0.0": { release: "v0.3.0", kinds: { cards: "cards two", sort: "sort one" } },
  };
  const index = { module_format_version: "0.7", modules: {} };
  const built = {};
  for (const [name, { release: tag, kinds, withdrawn }] of Object.entries(packages)) {
    const [id, version] = name.split(" ");
    const pkg = packageOf(dir, id, version, ownKinds[name] ?? kinds, { fileOf: fileOf[name], change: change[name] });
    const archive = `sha256-${pkg.digest.slice("sha256:".length)}.tar.gz`;
    const folder = path.join(releases, "modules", tag);
    fs.mkdirSync(folder, { recursive: true });
    assert.equal(spawnSync("/usr/bin/tar", ["-czf", path.join(folder, archive), "-C", pkg.folder, "."]).status, 0);
    fs.writeFileSync(path.join(folder, `${archive}.sigstore.json`), "{}");
    index.modules[id] ??= {};
    index.modules[id][version] = { module_format_version: "0.7", package_digest: pkg.digest, release: tag, bundles: pkg.bundles, ...(withdrawn ? { withdrawn } : {}) };
    built[name] = pkg;
  }
  // A package that pins no bundle: its archive is in no release, so reading it would fail.
  index.modules["novatrail/plain"] = { "1.0.0": { module_format_version: "0.7", package_digest: `sha256:${"a".repeat(64)}`, release: "v0.3.0" } };

  const pins = path.join(dir, "pins");
  const state = { index, pin: null, dir, releases, pins };
  edit?.(state);
  const indexText = JSON.stringify(state.index);
  fs.writeFileSync(path.join(releases, "modules", "v0.3.0", "module-index.json"), indexText);
  fs.writeFileSync(path.join(releases, "modules", "v0.3.0", "module-index.json.sigstore.json"), "{}");
  fs.mkdirSync(path.join(pins, "v0.1.5"), { recursive: true });
  const pin = state.pin ?? JSON.stringify({ release: "v0.3.0", index: digest(indexText) }, null, 2);
  fs.writeFileSync(path.join(pins, "v0.1.5", "modules.json"), pin);

  const deploy = path.join(dir, "deploy");
  fs.mkdirSync(path.join(deploy, "production"), { recursive: true });
  const list = {
    format: 1,
    api: { release: "v0.1.5", binary: { name: "api_v0.1.5_linux_amd64", sha256: "1".repeat(64) }, dockerfile: { sha256: "2".repeat(64) } },
    app: { release: "v0.3.0", archive: { name: "app_v0.3.0.tar.gz", sha256: "3".repeat(64) }, deployment: { sha256: "4".repeat(64) } },
    admission: { rung: "full" },
  };
  fs.writeFileSync(path.join(deploy, "production.json"), JSON.stringify(list));

  const outputsFile = path.join(dir, "outputs.json");
  fs.writeFileSync(outputsFile, outputsOf("novatrail-test-0-widgets", "https://novatrail-test-0-widgets.web.app"));

  const verify = path.join(dir, "verify");
  fs.writeFileSync(verify, 'case "$4" in *"$1"*) echo "release-verify: the bundle does not hold $4" >&2; exit 1;; esac\n');

  // Each bundle's path, with its bytes and its policy, as the release must serve it.
  const served = {};
  for (const pkg of Object.values(built)) {
    for (const kind of fs.readdirSync(path.join(pkg.folder, "device", "widgets")).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5))) {
      let bundle;
      try {
        bundle = JSON.parse(fs.readFileSync(path.join(pkg.folder, "device", "widgets", `${kind}.bundle.json`), "utf8"));
      } catch {
        continue;
      }
      served[`/packages/sha256-${pkg.digest.slice(7)}/device/widgets/${kind}.html`] = { bytes: fs.readFileSync(path.join(pkg.folder, "device", "widgets", `${kind}.html`)), policy: bundlePolicy(bundle) };
    }
  }

  // The widgets' site answering as it must once the release is out; `breaks` changes one answer.
  const site = (breaks = {}) => async (url, options) => {
    assert.equal(options.redirect, "manual");
    const where = new URL(url).pathname;
    const bundle = served[where];
    let answer = bundle
      ? {
          status: 200,
          body: bundle.bytes,
          headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": bundle.policy, "x-content-type-options": "nosniff", "strict-transport-security": "max-age=31556926", "cache-control": "public, max-age=31536000, immutable" },
        }
      : { status: 404, body: "not found", headers: {} };
    const broken = Object.entries(breaks).find(([prefix]) => where.startsWith(prefix))?.[1];
    if (broken) answer = broken(answer);
    return new Response(answer.body, { status: answer.status, headers: answer.headers });
  };

  const standIns = (refuse = "//") => ({ releases, pins, verifier: ["/bin/sh", verify, refuse] });
  return {
    built,
    served,
    index: state.index,
    deploy,
    outputsFile,
    site,
    release: ({ breaks, token = "synthetic-token", refuse, fetchSite = site(breaks), sleep = async () => {}, log } = {}) =>
      release({ outputsFile, deployDir: deploy, token, api: hostingApi(), standIns: standIns(refuse), fetchSite, sleep, log }),
    check: ({ breaks, fetchSite = site(breaks), log } = {}) => check({ outputsFile, deployDir: deploy, standIns: standIns(), fetchSite, log }),
  };
}

test("a release: every bundle of every package of the index that pins one, at its package's path, under its own policy", async () => {
  const w = world();
  const lines = await w.release();
  assert.deepEqual(
    hosting.calls.map((c) => c.replace(/v\d+(?=[:?/]|$)/, "v*").replace(/\/[0-9a-f]{64}$/, "/<hash>")),
    [
      "POST /v1beta1/sites/novatrail-test-0-widgets/versions",
      "POST /v1beta1/sites/novatrail-test-0-widgets/versions/v*:populateFiles",
      ...Array(3).fill("POST /upload/sites/novatrail-test-0-widgets/versions/v*/<hash>"),
      "PATCH /v1beta1/sites/novatrail-test-0-widgets/versions/v*?update_mask=status",
      `POST /v1beta1/sites/novatrail-test-0-widgets/releases?versionName=${encodeURIComponent("sites/novatrail-test-0-widgets/versions/")}v*`,
    ],
  );
  const files = releasedFiles();
  const paths = Object.keys(w.served).sort((a, b) => a.localeCompare(b));
  assert.equal(paths.length, 4, "the withdrawn version's bundle too, and the bundle two packages pin at each package's path");
  assert.deepEqual(Object.keys(files).sort((a, b) => a.localeCompare(b)), paths);
  for (const where of paths) assert.ok(files[where].equals(w.served[where].bytes), where);
  assert.equal(hosting.released.message, releaseMessage({ release: "v0.3.0", index: digest(JSON.stringify(w.index)) }));
  assert.match(lines[0], /^api v0\.1\.5 pins modules v0\.3\.0: 3 of its packages pin 4 bundles, each verified$/);
  assert.match(lines.at(-2), / released: the bundles of modules v0\.3\.0$/);
  assert.match(lines.at(-1), /^https:\/\/novatrail-test-0-widgets\.web\.app answers as the release has it: its 4 bundles, each under its policy, and a 404 elsewhere$/);
});

test("the version's configuration: each bundle's path under its policy, nosniff, HSTS and an immutable cache, and no rewrite", async () => {
  const w = world();
  await w.release();
  const { config, labels } = hosting.versions[hosting.released.versionName];
  const paths = Object.keys(w.served).sort((a, b) => a.localeCompare(b));
  assert.deepEqual(config, servingConfig(paths.map((where) => ({ where, policy: w.served[where].policy }))));
  assert.deepEqual(
    config.headers.map((h) => h.glob),
    paths,
  );
  for (const { glob, headers } of config.headers) {
    assert.deepEqual(headers, {
      "Content-Security-Policy": w.served[glob].policy,
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=31536000",
      "Cache-Control": "public, max-age=31536000, immutable",
    });
    assert.match(headers["Content-Security-Policy"], /^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/]{43}='; style-src 'sha256-[A-Za-z0-9+/]{43}='; base-uri 'none'; form-action 'none'$/);
  }
  assert.equal(config.rewrites, undefined);
  assert.deepEqual(labels, { "deployment-tool": "novatrail-infra" });
});

test("the policy of a bundle is the widget protocol's, by its two hash sources", () => {
  assert.equal(
    bundlePolicy({ script: `sha256-${"A".repeat(43)}=`, style: `sha256-${"B".repeat(43)}=` }),
    `default-src 'none'; script-src 'sha256-${"A".repeat(43)}='; style-src 'sha256-${"B".repeat(43)}='; base-uri 'none'; form-action 'none'`,
  );
});

test("refusals before anything is made on Hosting", async (t) => {
  const tamper = (file, text) => (folder) => fs.writeFileSync(path.join(folder, file), text);
  const cases = [
    ["no token", {}, { token: "" }, /HOSTING_ACCESS_TOKEN is not set/],
    ["a modules.json that is not JSON", { edit: (s) => (s.pin = "") }, {}, /modules\.json of api v0\.1\.5 is not JSON/],
    ["a modules.json with a member api does not read", { edit: (s) => (s.pin = JSON.stringify({ release: "v0.3.0", index: `sha256:${"0".repeat(64)}`, extra: 1 })) }, {}, /modules\.json of api v0\.1\.5 is not a release of modules and the digest of its index/],
    ["a modules.json whose release is no tag", { edit: (s) => (s.pin = JSON.stringify({ release: "latest", index: `sha256:${"0".repeat(64)}` })) }, {}, /is not a release of modules and the digest of its index/],
    ["a modules.json larger than a pin", { edit: (s) => (s.pin = " ".repeat(5000)) }, {}, /modules\.json of api v0\.1\.5 is larger than a pin/],
    ["an index of another digest", { edit: (s) => (s.pin = JSON.stringify({ release: "v0.3.0", index: `sha256:${"0".repeat(64)}` })) }, {}, /module-index\.json of modules v0\.3\.0 is not of the digest modules\.json of api v0\.1\.5 names, sha256:0{64}/],
    ["an index release-verify refuses", {}, { refuse: "module-index" }, /release-verify refused module-index\.json of modules v0\.3\.0/],
    ["an archive release-verify refuses", {}, { refuse: "v0.2.0/sha256-" }, /release-verify refused sha256-[0-9a-f]{64}\.tar\.gz of modules v0\.2\.0/],
    ["an index with no modules", { edit: (s) => (s.index = { module_format_version: "0.7" }) }, {}, /the index names no modules/],
    ["an entry with no package digest", { edit: (s) => (s.index.modules["novatrail/cards"]["1.0.0"].package_digest = "sha256:short") }, {}, /the entry novatrail\/cards 1\.0\.0 of the index names no package digest/],
    ["an entry with no release", { edit: (s) => (s.index.modules["novatrail/cards"]["1.0.0"].release = "main") }, {}, /the entry novatrail\/cards 1\.0\.0 of the index names no release of modules/],
    ["an entry whose bundle is no digest", { edit: (s) => s.index.modules["novatrail/cards"]["1.0.0"].bundles.push("cards") }, {}, /the entry novatrail\/cards 1\.0\.0 of the index names a bundle that is no digest/],
    ["an entry that names a bundle its package does not list", { edit: (s) => s.index.modules["novatrail/cards"]["1.1.0"].bundles.push(`sha256:${"b".repeat(64)}`) }, {}, /lists the bundles sha256:[0-9a-f]{64} in its device part, and its entry of the index names sha256:b{64}, sha256:[0-9a-f]{64}/],
    ["an archive with no package in it", { change: { "novatrail/cards 1.1.0": (folder) => fs.rmSync(path.join(folder, "inventory.json")) } }, {}, /the package novatrail\/cards 1\.1\.0, sha256-[0-9a-f]{64}\.tar\.gz of modules v0\.3\.0, holds no inventory\.json/],
    ["an inventory not of the package's digest", { change: { "novatrail/cards 1.1.0": (folder) => fs.appendFileSync(path.join(folder, "inventory.json"), " ") } }, {}, /holds an inventory\.json not of the package's digest/],
    ["a listing not of the inventory's digest", { change: { "novatrail/cards 1.1.0": tamper("device.json", JSON.stringify({ widgets: {} })) } }, {}, /holds a device\.json not of the digest its inventory names/],
    ["a bundle not of the listing's digest", { change: { "novatrail/sorting 1.0.0": tamper("device/widgets/sort.html", "<script>fetch('//elsewhere')</script>") } }, {}, /novatrail\/sorting 1\.0\.0, .* holds a sort\.html not of the digest its listing names/],
    ["a bundle's file not of the listing's digest", { change: { "novatrail/sorting 1.0.0": tamper("device/widgets/sort.bundle.json", "{}") } }, {}, /holds a sort\.bundle\.json not of the digest its listing names/],
    ["a bundle missing from its package", { change: { "novatrail/sorting 1.0.0": (folder) => fs.rmSync(path.join(folder, "device", "widgets", "sort.html")) } }, {}, /holds no device\/widgets\/sort\.html/],
    ["a bundle that is a link", { change: { "novatrail/sorting 1.0.0": (folder) => {
      fs.rmSync(path.join(folder, "device", "widgets", "sort.html"));
      fs.symlinkSync("/etc/passwd", path.join(folder, "device", "widgets", "sort.html"));
    } } }, {}, /holds \.\/device\/widgets\/sort\.html, which is neither a file nor a folder/],
  ];
  for (const [name, setup, options, message] of cases) {
    await t.test(name, async () => {
      const w = world(setup);
      await assert.rejects(w.release(options), message);
      assert.equal(hosting.calls.length, 0, `nothing is asked of Hosting:\n${hosting.calls.join("\n")}`);
    });
  }
});

// A package whose files hold to every digest, its bundle's file among them, but whose bundle's file
// says other than its listing.
test("a bundle's file that names another kind, another bundle or no hash sources is refused", async (t) => {
  const cases = [
    ["another kind", (file) => ({ ...file, kind: "sort" })],
    ["another bundle", (file) => ({ ...file, digest: `sha256:${"c".repeat(64)}` })],
    ["no hash source of the script", (file) => ({ ...file, script: "unsafe-inline" })],
    ["no hash source of the look", ({ style, ...file }) => file],
  ];
  for (const [name, wrong] of cases) {
    await t.test(name, async () => {
      const w = world({ fileOf: { "novatrail/cards 1.1.0": wrong } });
      await assert.rejects(w.release(), /the package novatrail\/cards 1\.1\.0, .* holds a cards\.bundle\.json that does not name the kind cards, its bundle's digest and the hash sources of its script and its look/);
      assert.equal(hosting.calls.length, 0);
    });
  }
  await t.test("a bundle's file that is not JSON", async () => {
    const w = world({ fileOf: { "novatrail/cards 1.1.0": () => "{" } });
    await assert.rejects(w.release(), /the package novatrail\/cards 1\.1\.0, .* its cards\.bundle\.json is not JSON/);
  });
});

test("a kind's name that is no widget kind's is refused", async () => {
  const w = world({ kinds: { "novatrail/cards 1.1.0": { Cards: "cards two" } } });
  await assert.rejects(w.release(), /the package novatrail\/cards 1\.1\.0, .* lists "Cards", which is no widget kind's name/);
  assert.equal(hosting.calls.length, 0);
});

test("an answer of Hosting that refuses is said, with its status", async () => {
  const w = world();
  hosting.fail = "POST /v1beta1/sites/novatrail-test-0-widgets/releases";
  await assert.rejects(w.release(), /Hosting answered 403 to the release of sites\/novatrail-test-0-widgets\/versions\/v1/);
});

test("the check after the release says every answer that is wrong, in rounds", async (t) => {
  await t.test("the site as the release has it passes", async () => {
    const lines = await world().check();
    assert.match(lines.at(-1), /answers as the release has it: its 4 bundles/);
  });
  await t.test("a bundle under another policy, a root that answers, and a gone bundle that answers", async () => {
    await assert.rejects(
      world().check({
        breaks: {
          "/packages/": (a) => (a.status === 200 ? { ...a, headers: { ...a.headers, "content-security-policy": "default-src *" } } : { status: 200, body: "", headers: {} }),
          "/": (a) => a,
        },
      }),
      (error) => {
        assert.match(error.message, /sent content-security-policy: default-src \*, not default-src 'none'/);
        assert.match(error.message, /\/packages\/sha256-[0-9a-f]{64}\/device\/widgets\/gone\.html answered 200, not 404/);
        return true;
      },
    );
  });
  await t.test("a site that turns in the second round passes the release", async () => {
    const w = world();
    const waits = [];
    const fresh = w.site();
    const fetchSite = async (url, options) => (waits.length ? fresh(url, options) : new Response("not found", { status: 404 }));
    const logged = [];
    const lines = await w.release({ fetchSite, sleep: async (ms) => waits.push(ms), log: (line) => logged.push(line) });
    assert.equal(waits.length, 1);
    assert.match(logged.find((line) => line.includes("round 1 of 13")), /answered 404, not 200/);
    assert.match(lines.at(-1), /in round 2 of 13: its 4 bundles/);
    assert.deepEqual(lines, logged);
  });
});

test("modules.json is read from api's repository at the tag, and refused when it cannot be", async (t) => {
  const answers = { "/v0.1.5/modules.json": [200, JSON.stringify({ release: "v0.3.0", index: `sha256:${"d".repeat(64)}` })], "/v0.1.6/modules.json": [404, "404: Not Found"] };
  const server = http.createServer((req, res) => {
    const [status, body] = answers[req.url] ?? [500, "no"];
    res.writeHead(status, { "Content-Type": "text/plain" });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const apiFiles = `http://127.0.0.1:${server.address().port}`;
  try {
    await t.test("at the tag", async () => {
      assert.deepEqual(await modulesPin("v0.1.5", { apiFiles }), { release: "v0.3.0", index: `sha256:${"d".repeat(64)}` });
    });
    await t.test("not at the tag", async () => {
      await assert.rejects(modulesPin("v0.1.6", { apiFiles }), /\/v0\.1\.6\/modules\.json answered 404/);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  await t.test("with nothing to answer", async () => {
    await assert.rejects(modulesPin("v0.1.5", { apiFiles: "http://127.0.0.1:1" }), /modules\.json cannot be read/);
  });
  await t.test("from a folder that holds none", async () => {
    await assert.rejects(modulesPin("v0.1.5", { pins: os.tmpdir() }), /api v0\.1\.5 holds no modules\.json/);
  });
});

test("the entries of the index are read by their places, and only those that pin a bundle", () => {
  const bundle = `sha256:${"e".repeat(64)}`;
  const entries = entriesWithBundles({
    module_format_version: "0.9",
    modules: {
      "novatrail/a": { "1.0.0": { package_digest: `sha256:${"1".repeat(64)}`, release: "v0.1.0", bundles: [bundle], later_member: true }, "1.1.0": { package_digest: `sha256:${"2".repeat(64)}`, release: "v0.2.0", bundles: [] } },
      "novatrail/b": { "1.0.0": { package_digest: `sha256:${"3".repeat(64)}`, release: "v0.2.0" } },
    },
    courses: { "novatrail/c": {} },
  });
  assert.deepEqual(entries, [{ module: "novatrail/a", version: "1.0.0", digest: `sha256:${"1".repeat(64)}`, release: "v0.1.0", bundles: [bundle] }]);
  for (const index of [null, {}, { modules: [] }, { modules: null }]) assert.throws(() => entriesWithBundles(index), /the index names no modules/);
});

test("the command line says how it is used, and refuses with no token before any network", () => {
  const usage = spawnSync(process.execPath, [script, "publish"], { encoding: "utf8" });
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /usage: widgets release\|check <outputs\.json> \[<deploy dir>\]/);

  const w = world();
  const noToken = spawnSync(process.execPath, [script, "release", w.outputsFile, w.deploy], { encoding: "utf8", env: { ...process.env, HOSTING_ACCESS_TOKEN: "" } });
  assert.equal(noToken.status, 1);
  assert.match(noToken.stderr, /^widgets: HOSTING_ACCESS_TOKEN is not set/m);
});

test("outputs that name no widgets' site, or no https address of it, are refused", async () => {
  const w = world();
  fs.writeFileSync(w.outputsFile, JSON.stringify({ hosting_site: { value: "novatrail-test-0" } }));
  await assert.rejects(w.release(), /the configuration's outputs name no widgets_url/);
  fs.writeFileSync(w.outputsFile, outputsOf("novatrail-test-0-widgets", "http://novatrail-test-0-widgets.web.app"));
  await assert.rejects(w.release(), /name widgets_url http:\/\/novatrail-test-0-widgets\.web\.app, which is no https URL/);
  assert.equal(hosting.calls.length, 0);
});

test("a package whose listing names a kind with no digest of its bundle is refused by name", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "widgets-kind-"));
  const device = JSON.stringify({ widgets: { cards: { bundle_file: listed("{}") } } });
  const inventory = JSON.stringify({ device_part: listed(device) });
  fs.writeFileSync(path.join(folder, "device.json"), device);
  fs.writeFileSync(path.join(folder, "inventory.json"), inventory);
  const entry = { module: "novatrail/cards", version: "1.0.0", release: "v0.3.0", digest: digest(inventory), bundles: [] };
  assert.throws(() => bundlesOf(entry, folder), /the package novatrail\/cards 1\.0\.0, .* lists the kind "cards" with no digest of its bundle/);
  fs.rmSync(folder, { recursive: true, force: true });
});
