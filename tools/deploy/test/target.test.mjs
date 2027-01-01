// tools/deploy/target.mjs against git repositories made here — an origin and its clone — and a
// stand-in for GitHub's API on this machine, and the shape of .github/workflows/deploy.yml it is
// held to: no network. Run by `just deploy-target-test`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { decide, environmentsHoldToMain, identity, lastDelivered, partsOfInputs, Refusal, tipOfMain } from "../target.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..", "..");
const script = path.join(here, "..", "target.mjs");

const made = [];
after(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

const list = (apiRelease = "v0.1.5", appRelease = "v0.1.0") => ({
  format: 1,
  api: { release: apiRelease, binary: { name: `api_${apiRelease}_linux_amd64`, sha256: "1".repeat(64) }, dockerfile: { sha256: "2".repeat(64) } },
  app: { release: appRelease, archive: { name: `app_${appRelease}.tar.gz`, sha256: "3".repeat(64) }, deployment: { sha256: "4".repeat(64) } },
  admission: { rung: "full" },
});
const facts = { openai: { data_processing_agreement: ["adult"] } };
const tfvars = 'project_id = "novatrail-x"\napi_image  = "us-east4-docker.pkg.dev/novatrail-x/images/api@sha256:' + "5".repeat(64) + '"\napi_serving = true\n';
const setUp = { "tofu/ci.env": "GCP_WORKLOAD_IDENTITY_PROVIDER=projects/1/locations/global/workloadIdentityPools/infra-github/providers/github\n", "tofu/production.auto.tfvars": tfvars, "tofu/backend.hcl": 'bucket = "novatrail-x-state"\n' };

// An origin and its clone; commit() writes files, commits them and pushes main.
function repository() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-target-test-"));
  made.push(dir);
  const origin = path.join(dir, "origin.git");
  const clone = path.join(dir, "clone");
  const g = (cwd, ...args) => {
    const r = spawnSync("/usr/bin/git", ["-C", cwd, ...args], { encoding: "utf8" });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  fs.mkdirSync(origin);
  g(origin, "init", "-q", "--bare", "-b", "main");
  g(dir, "clone", "-q", origin, clone);
  g(clone, "config", "user.email", "test@example.com");
  g(clone, "config", "user.name", "test");
  g(clone, "config", "commit.gpgsign", "false");
  g(clone, "checkout", "-q", "-b", "main");
  const commit = (files) => {
    for (const [file, content] of Object.entries(files)) {
      const where = path.join(clone, file);
      if (content === null) {
        fs.rmSync(where, { force: true });
        continue;
      }
      fs.mkdirSync(path.dirname(where), { recursive: true });
      fs.writeFileSync(where, typeof content === "string" ? content : JSON.stringify(content, null, 2));
    }
    g(clone, "add", "-A");
    g(clone, "commit", "-q", "--allow-empty", "-m", "change");
    g(clone, "push", "-q", "origin", "main");
    return g(clone, "rev-parse", "HEAD");
  };
  return { clone, commit, git: (...args) => g(clone, ...args) };
}

const decideAt = (r, commit, base, byHand = null) => decide({ dir: r.clone, commit, tip: tipOfMain(r.clone), base, byHand });

test("main moved on: nothing is delivered, and the run says so", () => {
  const r = repository();
  const first = r.commit({ ...setUp, "deploy/production.json": list() });
  r.commit({ README: "next" });
  const d = decideAt(r, first, null);
  assert.equal(d.deliver, false);
  assert.match(d.lines[0], /main stands on [0-9a-f]{12} now, not on [0-9a-f]{12}: its own run delivers it/);
});

test("a project not set up yet: nothing is delivered, and the files it waits for are named", () => {
  const r = repository();
  const commit = r.commit({ "tofu/production.auto.tfvars": setUp["tofu/production.auto.tfvars"], "deploy/production.json": list() });
  const d = decideAt(r, commit, null);
  assert.equal(d.deliver, false);
  assert.match(d.lines[0], /the project is not set up yet: tofu\/ci\.env, tofu\/backend\.hcl not at/);
});

test("no list: the configuration alone", () => {
  const r = repository();
  const d = decideAt(r, r.commit(setUp), null);
  assert.deepEqual({ ...d, lines: undefined }, { deliver: true, commit: d.commit, image: false, api: false, facts: false, app: false, widgets: false, ios: false, lines: undefined });
});

test("no run has delivered yet: every part of the list", () => {
  const r = repository();
  const d = decideAt(r, r.commit({ ...setUp, "deploy/production.json": list(), "deploy/production/facts.json": facts }), null);
  assert.deepEqual([d.deliver, d.image, d.api, d.facts, d.app, d.widgets], [true, false, true, true, true, true]);
  assert.match(d.lines.join("\n"), /no run has delivered the list yet/);
});

// A list of the values over lines is read to its "]", and a comment or a space moves nothing.
test("the catalog's list over lines is read whole, and its comments and spaces are not values", async (t) => {
  const over = (...ids) => `${tfvars}api_catalog_modules = [\n${ids.map((id) => `  "${id}",\n`).join("")}]\n`;
  const cases = [
    ["a module put in", over("novatrail/olympiad-tasks-1", "novatrail/check-board"), true],
    ["a comment and spaces alone", over("novatrail/olympiad-tasks-1").replace('"novatrail/olympiad-tasks-1",', '"novatrail/olympiad-tasks-1" ,  # the math'), false],
  ];
  for (const [name, values, moves] of cases) {
    await t.test(name, () => {
      const r = repository();
      const delivered = r.commit({ ...setUp, "tofu/production.auto.tfvars": over("novatrail/olympiad-tasks-1"), "deploy/production.json": list(), "deploy/production/facts.json": facts });
      const d = decideAt(r, r.commit({ "tofu/production.auto.tfvars": values }), delivered);
      assert.equal(d.facts, moves, d.lines.join("\n"));
    });
  }
});

test("against the last run that delivered, each part changes alone, and the rest stays", async (t) => {
  const cases = [
    ["api", { "deploy/production.json": list("v0.1.6") }, { api: true, facts: false, app: false, widgets: true }],
    ["facts", { "deploy/production/facts.json": { openai: { data_processing_agreement: ["adult", "school"] } } }, { api: false, facts: true, app: false, widgets: false }],
    ["app", { "deploy/production.json": list("v0.1.5", "v0.1.1") }, { api: false, facts: false, app: true, widgets: true }],
    ["nothing of the list: the configuration alone", { "tofu/main.tf": "# changed" }, { api: false, facts: false, app: false, widgets: false }],
    ["the list's layout alone, the same values", { "deploy/production.json": JSON.stringify(list()) }, { api: false, facts: false, app: false, widgets: false }],
    // A self-hosted copy's folder of legal texts goes by the path of the facts.
    ["a copy's legal texts, put in", { "deploy/production/legal/VERSION": "3\n" }, { api: false, facts: true, app: false, widgets: false }],
    // What else the revision runs with goes by the same path: the apply alone makes a revision of it
    // that takes no traffic.
    ["the list's rung", { "deploy/production.json": { ...list(), admission: { rung: "author" } } }, { api: false, facts: true, app: false, widgets: false }],
    ["the rung of the values", { "tofu/production.auto.tfvars": `${tfvars}api_admission_rung = "author"\n` }, { api: false, facts: true, app: false, widgets: false }],
    ["the catalog's list", { "tofu/production.auto.tfvars": `${tfvars}api_catalog_modules = ["novatrail/check-board"]\n` }, { api: false, facts: true, app: false, widgets: false }],
    ["the modules of a new profile", { "tofu/production.auto.tfvars": `${tfvars}api_new_profile_modules = ["novatrail/check-board"]\n` }, { api: false, facts: true, app: false, widgets: false }],
    ["the key's version", { "tofu/production.auto.tfvars": `${tfvars}api_anthropic_key_version = "2"\n` }, { api: false, facts: true, app: false, widgets: false }],
    ["the origins of the native shells", { "tofu/production.auto.tfvars": `${tfvars}api_shell_origins = ["capacitor://localhost"]\n` }, { api: false, facts: true, app: false, widgets: false }],
    ["the mode of reading", { "tofu/production.auto.tfvars": `${tfvars}api_reading_mode = "single"\n` }, { api: false, facts: true, app: false, widgets: false }],
    ["another value of the configuration", { "tofu/production.auto.tfvars": `${tfvars}budget_amount = "6"\n` }, { api: false, facts: false, app: false, widgets: false }],
    ["a module put in a list over lines", { "tofu/production.auto.tfvars": `${tfvars}api_catalog_modules = [\n  "novatrail/check-board",\n]\n` }, { api: false, facts: true, app: false, widgets: false }],
  ];
  for (const [name, change, want] of cases) {
    await t.test(name, () => {
      const r = repository();
      const delivered = r.commit({ ...setUp, "deploy/production.json": list(), "deploy/production/facts.json": facts });
      const d = decideAt(r, r.commit(change), delivered);
      assert.equal(d.deliver, true);
      assert.deepEqual({ api: d.api, facts: d.facts, app: d.app, widgets: d.widgets }, want, d.lines.join("\n"));
    });
  }
});

test("a change waiting behind a newer one is not lost: the parts count from the last run that delivered, not from the push before", () => {
  const r = repository();
  const delivered = r.commit({ ...setUp, "deploy/production.json": list(), "deploy/production/facts.json": facts });
  r.commit({ "deploy/production.json": list("v0.1.6") }); // its run waited, and was replaced
  const newest = r.commit({ "deploy/production/facts.json": { openai: { data_processing_agreement: [] } } });
  const d = decideAt(r, newest, delivered);
  assert.deepEqual({ api: d.api, facts: d.facts, app: d.app, widgets: d.widgets }, { api: true, facts: true, app: false, widgets: true });
});

test("a last run that delivered at a commit this history does not hold counts as none", () => {
  const r = repository();
  const d = decideAt(r, r.commit({ ...setUp, "deploy/production.json": list() }), "f".repeat(40));
  assert.deepEqual([d.api, d.facts, d.app], [true, true, true]);
  assert.match(d.lines.join("\n"), /which this history does not hold/);
});

test("until api_image is named, a changed api is its image alone, and the facts and app wait for the service", () => {
  const r = repository();
  const commit = r.commit({ ...setUp, "tofu/production.auto.tfvars": 'project_id = "novatrail-x"\n# api_image = "…"\n', "deploy/production.json": list(), "deploy/production/facts.json": facts });
  const d = decideAt(r, commit, null);
  assert.deepEqual([d.deliver, d.image, d.api, d.facts, d.app, d.widgets], [true, true, false, false, false, true]);
  assert.match(d.lines.join("\n"), /names no api_image yet, so api has no jobs: its image alone; name the digest it prints in api_image, then run api by hand/);
  assert.match(d.lines.join("\n"), /does not set api_serving = true yet, so api has no service for app to call: app waits for the run that sets it/);
});

test("with the jobs and no service yet, api goes and app waits: its deployment.json names the service", async (t) => {
  const image = 'api_image = "us-east4-docker.pkg.dev/novatrail-x/images/api@sha256:' + "5".repeat(64) + '"\n';
  for (const [name, serving, app] of [
    ["no api_serving", "", false],
    ["api_serving = false", "api_serving = false\n", false],
    ["api_serving = true # the service", "api_serving = true # the service\n", true],
    ["api_serving = \"true\", which OpenTofu reads as true", 'api_serving = "true"\n', true],
    ["api_serving = truely, no value of its", "api_serving = truely\n", false],
  ]) {
    await t.test(name, () => {
      const r = repository();
      const d = decideAt(r, r.commit({ ...setUp, "tofu/production.auto.tfvars": image + serving, "deploy/production.json": list(), "deploy/production/facts.json": facts }), null);
      assert.deepEqual([d.deliver, d.api, d.facts, d.app], [true, true, true, app], d.lines.join("\n"));
      assert.equal(/app waits/.test(d.lines.join("\n")), !app);
    });
  }
});

test("the run that brings api's service delivers app, which waited for it, though app has not changed since", () => {
  const r = repository();
  const image = 'api_image = "us-east4-docker.pkg.dev/novatrail-x/images/api@sha256:' + "5".repeat(64) + '"\n';
  const held = r.commit({ ...setUp, "tofu/production.auto.tfvars": image, "deploy/production.json": list(), "deploy/production/facts.json": facts });
  const first = decideAt(r, held, null);
  assert.equal(first.app, false, first.lines.join("\n"));
  const serving = r.commit({ "tofu/production.auto.tfvars": image + "api_serving = true\n" });
  const d = decideAt(r, serving, held);
  assert.deepEqual([d.api, d.facts, d.app, d.widgets], [false, false, true, false], d.lines.join("\n"));
  assert.match(d.lines.join("\n"), /sets api_serving = true since the last run that delivered: app, which waited for the service/);
  const next = decideAt(r, r.commit({ "tofu/main.tf": "# changed" }), serving);
  assert.equal(next.app, false, "once delivered with the service, app goes again only when it changes");
});

test("the app for iOS goes when its block or the deployment.json inside it changed, once the list names a release of it", async (t) => {
  const values = { bundleId: "org.example.novatrail", name: "NovaTrail", googleClientId: "0-synthetic.apps.googleusercontent.com" };
  const ios = (release) => ({ ...values, release, archive: { name: `app-ios_${release}.tar.gz`, sha256: "6".repeat(64) }, site: { name: `app_${release}.tar.gz`, sha256: "3".repeat(64) } });
  const before = { ...list(), ios: ios("v0.1.0") };
  const file = { ...before, app: { ...before.app, deployment: { sha256: "7".repeat(64) } } };
  const cases = [
    ["the values alone, and no release", list(), { ...list(), ios: values }, false, false],
    ["the first release", { ...list(), ios: values }, { ...list(), ios: ios("v0.1.0") }, true, false],
    ["the next release, the site as it was", before, { ...before, ios: ios("v0.1.1") }, true, false],
    ["another name under the icon", before, { ...before, ios: { ...ios("v0.1.0"), name: "Mine" } }, true, false],
    ["the site alone", before, { ...list("v0.1.5", "v0.1.1"), ios: ios("v0.1.0") }, false, true],
    ["another deployment.json", before, file, true, true],
    ["api alone", before, { ...list("v0.1.6"), ios: ios("v0.1.0") }, false, false],
    ["the block taken away", before, list(), false, false],
  ];
  for (const [name, was, is, wanted, site] of cases) {
    await t.test(name, () => {
      const r = repository();
      const delivered = r.commit({ ...setUp, "deploy/production.json": was, "deploy/production/facts.json": facts });
      const d = decideAt(r, r.commit({ "deploy/production.json": is }), delivered);
      assert.deepEqual([d.ios, d.app], [wanted, site], d.lines.join("\n"));
      assert.equal(/names no release of the app for iOS: none is built/.test(d.lines.join("\n")), Boolean(is.ios && !is.ios.release));
    });
  }

  await t.test("no run has delivered yet, with api's service and without it", () => {
    const r = repository();
    const files = { ...setUp, "deploy/production.json": before, "deploy/production/facts.json": facts };
    assert.equal(decideAt(r, r.commit(files), null).ios, true);
    const held = r.commit({ "tofu/production.auto.tfvars": tfvars.replace("api_serving = true\n", "") });
    const d = decideAt(r, held, null);
    assert.equal(d.ios, false);
    assert.match(d.lines.join("\n"), /the app for iOS waits for api's service too/);
    assert.equal(decideAt(r, r.commit({ "tofu/production.auto.tfvars": tfvars }), held).ios, true, "the run that brings the service delivers it");
  });

  await t.test("by hand: alone, and nothing where the list names no release", () => {
    const r = repository();
    const named = decideAt(r, r.commit({ ...setUp, "deploy/production.json": before }), null, "ios");
    assert.deepEqual([named.ios, named.app, named.widgets, named.api], [true, false, false, false]);
    const none = decideAt(r, r.commit({ "deploy/production.json": { ...list(), ios: values } }), null, "ios");
    assert.deepEqual([none.deliver, none.ios], [true, false]);
    assert.match(none.lines.join("\n"), /names no release of the app for iOS: none is built/);
  });
});

test("the inputs of a run started by hand are its parts, and only true or false", () => {
  assert.equal(partsOfInputs({ INPUT_IMAGE: "false", INPUT_API: "true", INPUT_FACTS: "false", INPUT_APP: "true", INPUT_WIDGETS: "false", INPUT_IOS: "false" }), "api,app");
  assert.equal(partsOfInputs({ INPUT_IMAGE: "false", INPUT_API: "false", INPUT_FACTS: "false", INPUT_APP: "false", INPUT_WIDGETS: "true", INPUT_IOS: "true" }), "widgets,ios");
  assert.equal(partsOfInputs({ INPUT_IMAGE: "false", INPUT_API: "false", INPUT_FACTS: "false", INPUT_APP: "false", INPUT_WIDGETS: "false", INPUT_IOS: "false" }), "");
  assert.throws(() => partsOfInputs({ INPUT_IMAGE: "", INPUT_API: "true", INPUT_FACTS: "false", INPUT_APP: "false", INPUT_WIDGETS: "false" }), /INPUT_IMAGE is "", not true or false/);
  assert.throws(() => partsOfInputs({ INPUT_IMAGE: "false", INPUT_API: "true", INPUT_FACTS: "false", INPUT_APP: "false" }), /INPUT_WIDGETS is undefined, not true or false/);
});

test("a run started by hand delivers the parts it names, widgets with api or app, and none when it names none", () => {
  const r = repository();
  const commit = r.commit({ ...setUp, "deploy/production.json": list() });
  const d = decideAt(r, commit, null, "image,app");
  assert.deepEqual([d.deliver, d.image, d.api, d.facts, d.app, d.widgets], [true, true, false, false, true, true]);
  const widgets = decideAt(r, commit, null, "widgets");
  assert.deepEqual([widgets.image, widgets.api, widgets.facts, widgets.app, widgets.widgets], [false, false, false, false, true]);
  // A part that may bring new packages, or a new frame of them, takes the widgets' site with it.
  const api = decideAt(r, commit, null, "api");
  assert.deepEqual([api.api, api.app, api.widgets], [true, false, true]);
  const none = decideAt(r, commit, null, "");
  assert.deepEqual([none.deliver, none.image, none.api, none.facts, none.app, none.widgets], [true, false, false, false, false, false]);
  assert.throws(() => decideAt(r, commit, null, "api,database"), /no part database: the parts are image, api, facts, app, widgets, ios/);
});

let server;
let api;
let answer = () => ({ status: 200, body: { workflow_runs: [] } });
let jobsOf = () => ({ status: 200, body: { jobs: [] } });
let environmentOf = null;
const asked = [];
before(async () => {
  server = http.createServer((req, res) => {
    asked.push({ url: req.url, authorization: req.headers.authorization });
    const jobs = /\/actions\/runs\/(\d+)\/jobs/.exec(req.url);
    const environment = /\/environments\/([^/?]+)(\/deployment-branch-policies)?/.exec(req.url);
    const { status, body } = environment && environmentOf ? environmentOf(decodeURIComponent(environment[1]), Boolean(environment[2])) : jobs ? jobsOf(Number(jobs[1])) : answer();
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  api = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test("the environments the configuration lends its identities to are there and run from main alone", async () => {
  const environments = {
    "production-config": { policy: { protected_branches: false, custom_branch_policies: true }, rules: [{ name: "main", type: "branch" }] },
    "acme-api": { policy: { protected_branches: false, custom_branch_policies: true }, rules: [{ name: "main", type: "branch" }] },
    open: { policy: null, rules: [] },
    protected: { policy: { protected_branches: true, custom_branch_policies: false }, rules: [] },
    wide: { policy: { protected_branches: false, custom_branch_policies: true }, rules: [{ name: "main", type: "branch" }, { name: "release/*", type: "branch" }] },
    tagged: { policy: { protected_branches: false, custom_branch_policies: true }, rules: [{ name: "main", type: "tag" }] },
  };
  answer = () => ({ status: 500, body: {} });
  environmentOf = (name, rules) => {
    const e = environments[name];
    if (!e) return { status: 404, body: { message: "Not Found" } };
    return rules ? { status: 200, body: { branch_policies: e.rules } } : { status: 200, body: { name, deployment_branch_policy: e.policy } };
  };
  await environmentsHoldToMain({ repository: "acme/platform", token: "synthetic", names: ["production-config", "acme-api"], api });
  for (const [name, message] of [
    ["acme-site", /there is no environment acme-site: a job in it would make it, with no rule of branches/],
    ["open", /the environment open is not run from chosen branches alone/],
    ["protected", /the environment protected is not run from chosen branches alone/],
    ["wide", /the environment wide is run from branch:main, branch:release\/\*, and not from main alone/],
    ["tagged", /the environment tagged is run from tag:main, and not from main alone/],
  ]) {
    await assert.rejects(environmentsHoldToMain({ repository: "acme/platform", token: "synthetic", names: ["production-config", name], api }), message, name);
  }
  await assert.rejects(environmentsHoldToMain({ repository: "", token: "synthetic", names: ["x"], api }), /GITHUB_REPOSITORY and GITHUB_TOKEN/);
  environmentOf = null;
});

test("the last run that delivered is the newest green run pushed to main whose Configuration went through", async () => {
  // Run 3 is green and delivered nothing: main had moved on, or the project was not set up.
  answer = () => ({ status: 200, body: { workflow_runs: [{ id: 3, head_sha: "c".repeat(40) }, { id: 2, head_sha: "b".repeat(40) }, { id: 1, head_sha: "a".repeat(40) }] } });
  jobsOf = (id) => ({ status: 200, body: { jobs: [{ name: "Target", conclusion: "success" }, { name: "Configuration", conclusion: id === 3 ? "skipped" : "success" }] } });
  asked.length = 0;
  assert.equal(await lastDelivered({ repository: "altnovatrail/infra", token: "synthetic", api }), "b".repeat(40));
  const { url, authorization } = asked[0];
  assert.equal(authorization, "Bearer synthetic");
  const query = new URL(url, api);
  assert.equal(query.pathname, "/repos/altnovatrail/infra/actions/workflows/deploy.yml/runs");
  assert.deepEqual(Object.fromEntries(query.searchParams), { branch: "main", event: "push", status: "success", per_page: "20" });
  assert.deepEqual(asked.slice(1).map((a) => new URL(a.url, api).pathname), ["/repos/altnovatrail/infra/actions/runs/3/jobs", "/repos/altnovatrail/infra/actions/runs/2/jobs"]);

  jobsOf = () => ({ status: 200, body: { jobs: [{ name: "Configuration", conclusion: "skipped" }] } });
  assert.equal(await lastDelivered({ repository: "altnovatrail/infra", token: "synthetic", api }), null);

  answer = () => ({ status: 200, body: { workflow_runs: [] } });
  assert.equal(await lastDelivered({ repository: "altnovatrail/infra", token: "synthetic", api }), null);

  answer = () => ({ status: 403, body: { message: "Resource not accessible by integration" } });
  await assert.rejects(lastDelivered({ repository: "altnovatrail/infra", token: "synthetic", api }), /GitHub answered 403 for the last run that delivered/);
  await assert.rejects(lastDelivered({ repository: "altnovatrail/infra", token: "", api }), Refusal);
});

test("tofu/ci.env: the provider and the configuration's identity, of their forms, and nothing else", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-target-test-"));
  made.push(dir);
  const file = path.join(dir, "ci.env");
  const good = "# printed by bootstrap.sh\nGCP_WORKLOAD_IDENTITY_PROVIDER=projects/123456789012/locations/global/workloadIdentityPools/infra-github/providers/github\nGCP_CONFIG_SERVICE_ACCOUNT=infra-config@novatrail-prod.iam.gserviceaccount.com\n";
  fs.writeFileSync(file, good);
  assert.deepEqual(identity(file), { provider: "projects/123456789012/locations/global/workloadIdentityPools/infra-github/providers/github", config_service_account: "infra-config@novatrail-prod.iam.gserviceaccount.com" });
  for (const [text, message] of [
    [good.replace("providers/github", "providers/github extra"), /names no provider of a federated pool/],
    [good.replace("infra-config@", "api-deploy@"), /names no infra-config identity/],
    [good + "GCP_PROJECT=novatrail-prod\n", /holds GCP_PROJECT, which it does not name/],
    [good + "GCP_CONFIG_SERVICE_ACCOUNT=infra-config@other-proj.iam.gserviceaccount.com\n", /not one line of KEY=value of its own/],
  ]) {
    fs.writeFileSync(file, text);
    assert.throws(() => identity(file), message);
  }
  assert.throws(() => identity(path.join(dir, "none.env")), /is not there: the project is not set up yet$/);
});

test("the command line: current fails once main moved on, and target prints its outputs", () => {
  const r = repository();
  const first = r.commit({ ...setUp, "deploy/production.json": list() });
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: r.clone, encoding: "utf8", env: { ...process.env, GITHUB_REPOSITORY: "", GITHUB_TOKEN: "" } });
  const here = run("target", first, "--by-hand=api");
  assert.equal(here.status, 0, here.stderr);
  assert.equal(here.stdout, `deliver=true\ncommit=${first}\nimage=false\napi=true\nfacts=false\napp=false\nwidgets=true\nios=false\n`);
  assert.equal(run("current", first).status, 0);

  r.commit({ README: "next" });
  const moved = run("current", first);
  assert.equal(moved.status, 1);
  assert.match(moved.stderr, /^target: main stands on [0-9a-f]{12} now, not on [0-9a-f]{12}: its own run delivers it, and this job would roll it back/m);
  // On a commit main left, target asks GitHub nothing and delivers nothing.
  const old = run("target", first);
  assert.equal(old.status, 0, old.stderr);
  assert.match(old.stdout, /^deliver=false$/m);
  assert.equal(run("target", first, "--parts=api").status, 1);

  // In the workflow a run started by hand names its parts by its inputs.
  const tip = r.commit({ README: "tip" });
  const dispatched = spawnSync(process.execPath, [script, "target", tip], { cwd: r.clone, encoding: "utf8", env: { ...process.env, GITHUB_EVENT_NAME: "workflow_dispatch", INPUT_IMAGE: "true", INPUT_API: "false", INPUT_FACTS: "false", INPUT_APP: "false", INPUT_WIDGETS: "false", INPUT_IOS: "false" } });
  assert.equal(dispatched.status, 0, dispatched.stderr);
  assert.match(dispatched.stdout, /^image=true$/m);
  assert.match(dispatched.stdout, /^api=false$/m);
});

// The workflow's shape: what actionlint cannot know.
test("the workflow: every job after target asks again on a retry, signs in only where it deploys, and every action is pinned", () => {
  const text = fs.readFileSync(path.join(root, ".github", "workflows", "deploy.yml"), "utf8");
  const jobs = {};
  let name = null;
  let inJobs = false;
  for (const line of text.split("\n")) {
    if (line === "jobs:") inJobs = true;
    else if (inJobs && /^ {2}[a-z]+:$/.test(line)) jobs[(name = line.trim().slice(0, -1))] = [];
    else if (inJobs && name) jobs[name].push(line);
  }
  assert.deepEqual(Object.keys(jobs), ["target", "config", "widgets", "api", "app", "web", "ios"]);
  // The configuration's own environment is fixed, as bootstrap.sh fixes it; the other two are the
  // configuration's outputs, which config checks before any job runs in them.
  const hosting = "\\$\\{\\{ needs\\.config\\.outputs\\.hosting_environment \\}\\}";
  const environments = { config: "production-config", widgets: hosting, api: "\\$\\{\\{ needs\\.config\\.outputs\\.deploy_environment \\}\\}", app: hosting };
  assert.match(jobs.config.join("\n"), /run: just ci-deploy-environments production-config "\$DEPLOY_ENVIRONMENT" "\$HOSTING_ENVIRONMENT"/, "config checks the environments");
  assert.match(jobs.config.join("\n"), /actions: read/, "config reads the environments");
  // A merge has no inputs: only a run by hand tells the apply that it may delete.
  assert.match(jobs.config.join("\n"), /DESTROY: \$\{\{ inputs\.destroy \}\}\n\s+run: just ci-tf-apply "\$\{DESTROY:-false\}"/, "config deletes only when told by hand");
  for (const [job, environment] of Object.entries(environments)) {
    const body = jobs[job].join("\n");
    assert.match(body, new RegExp(`^ {4}environment: ${environment}$`, "m"), job);
    assert.match(body, /if: github\.run_attempt != '1'\n\s+env:\n\s+COMMIT: \$\{\{ needs\.target\.outputs\.commit \}\}\n\s+run: just ci-deploy-current "\$COMMIT"/, `${job} asks again on a retry`);
    assert.match(body, /id-token: write/, job);
    assert.match(body, /ref: \$\{\{ needs\.target\.outputs\.commit \}\}/, `${job} deploys the commit target decided`);
  }
  // The widgets' bundles go before api's revision, which may serve new packages, and before app's
  // build, which frames them; a skipped release of them holds neither back, a failed one both.
  assert.match(jobs.api.join("\n"), /needs: \[target, config, widgets\]\n\s+if: >-\n\s+!cancelled\(\) && needs\.config\.result == 'success' &&\n\s+\(needs\.widgets\.result == 'success' \|\| needs\.widgets\.result == 'skipped'\) &&/);
  assert.match(jobs.app.join("\n"), /needs: \[target, config, widgets, api\]/);
  assert.match(jobs.app.join("\n"), /\(needs\.widgets\.result == 'success' \|\| needs\.widgets\.result == 'skipped'\)/);
  assert.match(jobs.widgets.join("\n"), /run: just deploy-widgets "\$RUNNER_TEMP\/outputs\.json"/);
  assert.doesNotMatch(jobs.target.join("\n"), /id-token|environment:/);
  // The app for iOS signs in to nothing in the cloud. A run whose api or widgets failed builds none:
  // the app calls them; one where they had nothing to do does. The environment is looked at before a
  // job names it, or GitHub would make it, open to every branch.
  const [web, ios] = [jobs.web.join("\n"), jobs.ios.join("\n")];
  for (const body of [web, ios]) {
    assert.doesNotMatch(body, /id-token/);
    assert.match(body, /if: github\.run_attempt != '1'\n\s+env:\n\s+COMMIT: \$\{\{ needs\.target\.outputs\.commit \}\}\n\s+run: (just ci-deploy-current|node tools\/deploy\/target\.mjs current) "\$COMMIT"/);
  }
  assert.match(ios, /ref: \$\{\{ needs\.target\.outputs\.commit \}\}/);
  // web has no environment to hold its checkout: it takes the run's own commit, the one target is asked about.
  assert.doesNotMatch(web, /ref:/);
  assert.match(jobs.target.join("\n"), /run: just ci-deploy-target "\$GITHUB_SHA" >> "\$GITHUB_OUTPUT"/);
  assert.match(web, /!cancelled\(\) && needs\.config\.result == 'success' && needs\.target\.outputs\.ios == 'true' &&\n\s+\(needs\.widgets\.result == 'success' \|\| needs\.widgets\.result == 'skipped'\) &&\n\s+\(needs\.api\.result == 'success' \|\| needs\.api\.result == 'skipped'\)/);
  assert.match(web, /run: just ci-deploy-environments production-ios/);
  assert.doesNotMatch(web, /environment:|secrets\./);
  assert.match(ios, /if: "!cancelled\(\) && needs\.web\.result == 'success'"/);
  assert.match(ios, /^ {4}environment: production-ios$/m);
  // Its secrets are in the steps that use them alone, and the build, which runs the project's code,
  // is none of them; the app's file stays on the machine, for an artifact would be everyone's.
  const steps = ios.split(/^ {6}- /m).slice(1);
  const withSecrets = steps.filter((step) => step.includes("secrets.")).map((step) => /run: (.*)/.exec(step)[1].split(" ").slice(1, 3).join(" "));
  assert.deepEqual(withSecrets, ["tools/deploy/ios-mac.mjs ready", "tools/deploy/testflight.mjs check", "tools/deploy/ios-mac.mjs sign", "tools/deploy/testflight.mjs send"]);
  assert.doesNotMatch(ios.slice(0, ios.indexOf("steps:")), /secrets\./);
  assert.doesNotMatch(ios, /upload-artifact/);
  assert.doesNotMatch(ios, /run_attempt \}\}/, "the number of a build is the run's, whatever the attempt");
  assert.match(text, /^concurrency:\n {2}group: deploy\n {2}cancel-in-progress: false$/m);
  for (const [, ref] of text.matchAll(/^\s+- uses: ([^\s]+)/gm)) {
    assert.ok(ref.startsWith("./") || /@[0-9a-f]{40}$/.test(ref), `${ref} is pinned by its commit`);
  }
  assert.doesNotMatch(text, /persist-credentials: true/);
});

test("the app for iOS is built in a pull request by the same machine, Xcode and Node.js as in the deployment, and with no secret", () => {
  const read = (...at) => fs.readFileSync(path.join(root, ...at), "utf8");
  const [deploy, check] = [read(".github", "workflows", "deploy.yml"), read(".github", "workflows", "ios.yml")];
  const only = (text, pattern) => {
    const found = [...text.matchAll(pattern)].map((one) => one[1]);
    assert.equal(found.length, 1, `${pattern} once`);
    return found[0];
  };
  for (const pattern of [/runs-on: (xcode-\S+)/g, /DEVELOPER_DIR: (\S+)/g, /got" != \$'([^']+)'/g, /node-version: (\S+)/g]) assert.equal(only(deploy, pattern), only(check, pattern));
  assert.equal(only(deploy, /node-version: (\S+)/g), only(read(".devcontainer", "Dockerfile"), /^ARG NODE_VERSION=(\S+)$/gm), "the Node.js of the Mac is the container's");
  assert.doesNotMatch(check, /secrets\.|environment:|pull_request_target/);
  for (const [, ref] of check.matchAll(/^\s+- uses: ([^\s]+)/gm)) assert.ok(ref.startsWith("./") || /@[0-9a-f]{40}$/.test(ref), `${ref} is pinned by its commit`);
});

test("a copy's legal texts changed or taken away are the facts' part, and the same folder is no change", () => {
  const r = repository();
  const delivered = r.commit({ ...setUp, "deploy/production.json": list(), "deploy/production/facts.json": facts, "deploy/production/legal/VERSION": "3\n", "deploy/production/legal/texts/privacy-policy/1.md": "# Policy\n" });
  const same = decideAt(r, r.commit({ README: "next" }), delivered);
  assert.deepEqual([same.api, same.facts, same.app], [false, false, false], same.lines.join("\n"));
  const changed = decideAt(r, r.commit({ "deploy/production/legal/texts/privacy-policy/1.md": "# Policy, version 1\n" }), delivered);
  assert.deepEqual([changed.api, changed.facts, changed.app], [false, true, false], changed.lines.join("\n"));
  const gone = decideAt(r, r.commit({ "deploy/production/legal/VERSION": null, "deploy/production/legal/texts/privacy-policy/1.md": null }), delivered);
  assert.deepEqual([gone.api, gone.facts, gone.app], [false, true, false], gone.lines.join("\n"));
});
