// tools/deploy/ios.mjs, what the app for iOS is built from, on a synthetic release of app and a
// stand-in for release-verify: no network. Run by `just deploy-ios-test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { files } from "../ios.mjs";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ios.mjs");
const made = [];
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

const deployment = JSON.stringify({
  format: 2,
  api: "https://api.example.org",
  widgets: "https://widgets.example.net",
  signIn: { service: "firebase", apiKey: "synthetic-key", authDomain: "novatrail-test-0.firebaseapp.com", projectId: "novatrail-test-0", appId: "1:2:web:3" },
});
const schema = JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", $id: "https://altnovatrail.github.io/spec/deployment/2/deployment.schema.json", type: "object" });
// The page's script, as app's release carries one: TypeScript, with no package, run in its folder.
const shell = `import { cpSync, writeFileSync, copyFileSync } from "node:fs";
const [site, deployment, folder]: string[] = process.argv.slice(2);
if (Object.keys(process.env).includes("SECRET")) throw new Error("a variable came through");
cpSync(site!, folder!, { recursive: true });
copyFileSync(deployment!, folder + "/deployment.json");
writeFileSync(folder + "/index.html", "the page of the shell");
`;

// A deploy/ whose list names a release of the app for iOS, and the folder of that release.
function world({ release = "v0.3.0", site = "v0.3.0", script: text = shell, edit } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-ios-test-"));
  made.push(dir);
  const put = (root, entries) => {
    for (const [name, content] of Object.entries(entries)) {
      fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
      fs.writeFileSync(path.join(root, name), content);
    }
  };
  const releases = path.join(dir, "releases");
  const pack = (name, entries) => {
    const from = path.join(dir, `of-${name}`);
    put(from, entries);
    const to = path.join(releases, "app", release);
    fs.mkdirSync(to, { recursive: true });
    assert.equal(spawnSync("/usr/bin/tar", ["-czf", path.join(to, name), "-C", from, "."]).status, 0);
    fs.writeFileSync(path.join(to, `${name}.sigstore.json`), "{}");
    return { name, sha256: hash(fs.readFileSync(path.join(to, name))) };
  };
  const built = pack(`app_${release}.tar.gz`, { "index.html": "the page of the site", "assets/index.js": "1", "deployment.schema.json": schema, "csp.json": "{}", NOTICE: "n", LICENSE: "l" });
  const project = pack(`app-ios_${release}.tar.gz`, {
    "release.json": JSON.stringify({ version: release, site: built }),
    "scripts/shell.ts": text,
    "ios/archive.sh": "#!/bin/sh\n",
    "ios/App/App/PrivacyInfo.xcprivacy": "",
  });
  const list = {
    format: 1,
    api: { release: "v0.1.0", binary: { name: "api_v0.1.0_linux_amd64", sha256: "1".repeat(64) }, dockerfile: { sha256: "2".repeat(64) } },
    app: { release: site, archive: { name: `app_${site}.tar.gz`, sha256: "3".repeat(64) }, deployment: { sha256: hash(deployment) } },
    ios: { bundleId: "org.example.novatrail", name: "My copy", googleClientId: "0-synthetic.apps.googleusercontent.com", release, archive: project, site: built },
    admission: { rung: "full" },
  };
  edit?.(list);
  const deploy = path.join(dir, "deploy");
  put(deploy, { "production.json": JSON.stringify(list), "production/deployment.json": deployment });
  const folder = path.join(dir, "out");
  const lines = [];
  return {
    folder, project, deploy, lines,
    run: (verifier = ["/bin/true"]) => files({ folder, deployDir: deploy, standIns: { releases, verifier }, log: (line) => lines.push(line) }),
  };
}

test("the project as it came, the page its own script writes, and the settings of the build", async () => {
  const w = world();
  const settings = { release: "v0.3.0", archive: "app-ios_v0.3.0.tar.gz", bundleId: "org.example.novatrail", name: "My copy", googleClientId: "0-synthetic.apps.googleusercontent.com" };
  process.env.SECRET = "not for a release's script";
  try {
    assert.deepEqual(await w.run(), settings);
  } finally {
    delete process.env.SECRET;
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.folder, "build.json"), "utf8")), settings);
  assert.deepEqual(fs.readdirSync(w.folder).sort(), ["app-ios_v0.3.0.tar.gz", "build.json", "web"]);
  assert.equal(hash(fs.readFileSync(path.join(w.folder, w.project.name))), w.project.sha256);
  assert.equal(fs.readFileSync(path.join(w.folder, "web", "index.html"), "utf8"), "the page of the shell");
  assert.equal(fs.readFileSync(path.join(w.folder, "web", "deployment.json"), "utf8"), deployment);
  assert.doesNotMatch(w.lines.join("\n"), /WARNING/);
});

test("a site of another release is said, and stops nothing", async () => {
  const w = world({ site: "v0.3.1" });
  await w.run();
  assert.equal(w.lines[0], "WARNING: the app for iOS is of app v0.3.0, and the site of v0.3.1");
});

test("refusals, each before a Mac is taken", async (t) => {
  for (const [name, setup, why, verifier] of [
    ["a list with the values alone", { edit: (l) => ["release", "archive", "site"].forEach((key) => delete l.ios[key]) }, /names no release of the app for iOS/],
    ["an archive release-verify refuses", {}, /release-verify refused app-ios_v0\.3\.0\.tar\.gz/, ["/bin/false"]],
    ["another deployment.json than the list's", { edit: (l) => (l.app.deployment.sha256 = "4".repeat(64)) }, /production\/deployment\.json has sha256/],
    ["a script that fails", { script: 'throw new Error("no page");' }, /scripts\/shell\.ts of app-ios_v0\.3\.0\.tar\.gz wrote no page: .*no page/s],
    ["a script that writes nothing", { script: "" }, /wrote no index\.html/],
  ]) {
    await t.test(name, async () => {
      await assert.rejects(world(setup).run(verifier), why);
    });
  }
  await t.test("a folder that is there", async () => {
    const w = world();
    fs.mkdirSync(w.folder);
    await assert.rejects(w.run(), /is there already/);
  });
});

test("the command line says how it is called, and refuses the list it is given", () => {
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  assert.match(run().stderr, /^ios: usage: ios <folder> \[<deploy dir>\]/);
  const w = world({ edit: (l) => ["release", "archive", "site"].forEach((key) => delete l.ios[key]) });
  const none = run(w.folder, w.deploy);
  assert.equal(none.status, 1);
  assert.match(none.stderr, /^ios: the list names no release of the app for iOS: there is nothing to build$/m);
});
