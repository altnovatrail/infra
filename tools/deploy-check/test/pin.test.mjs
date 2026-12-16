// The pin of a release in the deployment's list, on synthetic releases: no network. Run by
// `just deploy-check-test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { FILES, pin, pinned, sumsOf } from "../pin.mjs";
import { ROOT } from "../check.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const made = [];
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});
const temporary = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "infra-pin-"));
  made.push(dir);
  return dir;
};
const hash = (text) => crypto.createHash("sha256").update(text).digest("hex");

const LIST = {
  format: 1,
  api: { release: "v0.1.100", binary: { name: "api_v0.1.100_linux_amd64", sha256: "1".repeat(64) }, dockerfile: { sha256: "2".repeat(64) } },
  app: { release: "v0.1.81", archive: { name: "app_v0.1.81.tar.gz", sha256: "3".repeat(64) }, deployment: { sha256: "4".repeat(64) } },
  admission: { rung: "author" },
};

// A folder of a release's files, as ship lays them: SHA256SUMS of the files named, and the files.
function release(files, sums = files) {
  const folder = temporary();
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
  fs.writeFileSync(path.join(folder, "SHA256SUMS"), Object.entries(sums).map(([name, text]) => `${hash(text)}  ${name}\n`).join(""));
  return folder;
}

const API = { "api_v0.1.101_linux_amd64": "binary\n", Dockerfile: "FROM x\n" };
const APP = { "app_v0.1.82.tar.gz": "archive\n" };

test("raises api's block — tag, binary and Dockerfile — and app's — tag and archive —, and keeps the rest", () => {
  const api = pinned(LIST, "api", "v0.1.101", release(API));
  assert.deepEqual(api, { ...LIST, api: { release: "v0.1.101", binary: { name: "api_v0.1.101_linux_amd64", sha256: hash("binary\n") }, dockerfile: { sha256: hash("FROM x\n") } } });
  const app = pinned(api, "app", "v0.1.82", release(APP));
  assert.deepEqual(app, { ...api, app: { release: "v0.1.82", archive: { name: "app_v0.1.82.tar.gz", sha256: hash("archive\n") }, deployment: LIST.app.deployment } });
  // The list given is not changed.
  assert.equal(LIST.api.release, "v0.1.100");
});

test("refuses a repository the list does not deploy, a tag not vX.Y.Z, a list with no block, and a release whose files are not as their sums", () => {
  const folder = release(API);
  for (const [list, repo, tag, dir, why] of [
    [LIST, "spec", "v0.1.101", folder, /not a repository the list deploys: spec/],
    [LIST, "api", "v0.1", folder, /not a release's tag: v0\.1/],
    [{ format: 1 }, "app", "v0.1.82", folder, /the list has no block app: the first release of app goes into it by hand/],
    [LIST, "api", "v0.1.101", temporary(), /api v0\.1\.101: no SHA256SUMS in/],
    [LIST, "api", "v0.1.101", release({ Dockerfile: "FROM x\n" }), /its SHA256SUMS lists no api_v0\.1\.101_linux_amd64/],
    [LIST, "api", "v0.1.101", release({ Dockerfile: "FROM x\n" }, API), /api_v0\.1\.101_linux_amd64 is not in/],
    [LIST, "api", "v0.1.101", release({ ...API, Dockerfile: "FROM y\n" }, API), /Dockerfile in .* is not the file its SHA256SUMS lists/],
  ]) assert.throws(() => pinned(list, repo, tag, dir), why);
  assert.throws(() => sumsOf("abc  x\n"), /a line that names no sum and file: abc {2}x/);
});

test("writes the list in its form, the same again for the same release, and nothing when it refuses; the command line says what it wrote", () => {
  const deploy = temporary();
  const file = path.join(deploy, "production.json");
  const text = `${JSON.stringify(LIST, null, 2)}\n`;
  fs.writeFileSync(file, text);
  const folder = release(APP);
  assert.equal(pin("app", "v0.1.82", folder, deploy), `app v0.1.82: archive ${hash("archive\n")}`);
  const written = fs.readFileSync(file, "utf8");
  assert.equal(written, `${JSON.stringify({ ...LIST, app: { ...LIST.app, release: "v0.1.82", archive: { name: "app_v0.1.82.tar.gz", sha256: hash("archive\n") } } }, null, 2)}\n`);
  pin("app", "v0.1.82", folder, deploy);
  assert.equal(fs.readFileSync(file, "utf8"), written);
  assert.throws(() => pin("app", "v0.1.83", folder, deploy), /lists no app_v0\.1\.83\.tar\.gz/);
  assert.equal(fs.readFileSync(file, "utf8"), written);
  // A list the check refuses is put back as it was; one it passes stays.
  fs.writeFileSync(file, text);
  let checked = null;
  assert.throws(() => pin("app", "v0.1.82", folder, deploy, () => { checked = fs.readFileSync(file, "utf8"); return false; }), /deploy-check refused the list raised to app v0\.1\.82; it is as it was/);
  assert.equal(checked, written);
  assert.equal(fs.readFileSync(file, "utf8"), text);
  pin("app", "v0.1.82", folder, deploy, () => true);
  assert.equal(fs.readFileSync(file, "utf8"), written);
  assert.throws(() => pin("app", "v0.1.82", folder, temporary()), /the deployment's list is not there/);

  const main = path.join(here, "..", "pin.mjs");
  const ok = spawnSync(process.execPath, [main, "app", "v0.1.82", folder, deploy], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, `pin: app v0.1.82: archive ${hash("archive\n")}\n`);
  const usage = spawnSync(process.execPath, [main, "app"], { encoding: "utf8" });
  assert.equal(usage.status, 1);
  assert.equal(usage.stderr, "pin: usage: pin [--check] <api|app> <tag> <folder> [<deploy dir>]\n");
});

test("the repository's pins name a recipe of the justfile for api and app, with files that cover each file the pin reads, and the list as their path", () => {
  const pins = JSON.parse(fs.readFileSync(path.join(ROOT, ".github", "pins.json"), "utf8"));
  const justfile = fs.readFileSync(path.join(ROOT, "justfile"), "utf8");
  assert.deepEqual(Object.keys(pins).sort(), Object.keys(FILES).sort());
  for (const [repo, entry] of Object.entries(pins)) {
    assert.equal(entry.recipe, `pin-${repo}`);
    assert.match(justfile, new RegExp(`\\npin-${repo} tag folder: \\(_pin "${repo}" tag folder\\)\\n`));
    assert.deepEqual(entry.paths, ["deploy/production.json"]);
    const pattern = (file) => new RegExp(`^${file.replaceAll(".", "\\.").replaceAll("*", ".*").replaceAll("?", ".")}$`);
    for (const { name } of FILES[repo]("v1.2.3")) assert.ok(entry.files.some((file) => pattern(file).test(name)), `${repo}: ${name}`);
  }
});
