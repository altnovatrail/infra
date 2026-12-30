// The pin of a release of api or of app's build in the deployment's list: the block of the
// repository in <deploy dir>/production.json raised to the release — its tag, and the name and
// sha256 of each file the list names of it: api's binary linux_amd64 and its Dockerfile, app's
// archive — by the files of the release in a folder that spec's xrepo ship has filled and verified
// by .github/pins.json: SHA256SUMS, which release-verify accepted, and the files, each held to its
// line there. The block ios is the app for iOS out of a release of app, the archive of its project
// and that of the site: once it names a release, a release of app that has both raises it too, and
// the first is named by ios itself, by hand, for from then on the deployment builds the app and
// needs Apple's secrets. app's sha256 of deployment.json names the deployment's own file, no file
// of the release, and stays, as does every other key of the list. Nothing is written when a file is
// missing or not of its sum; the same release and folder write the same list again. With --check,
// deploy-check then checks the whole list against origin/main, and a list it refuses is put back as
// it was.
//
//   node tools/deploy-check/pin.mjs [--check] <api|app|ios> <tag> <folder> [<deploy dir>]

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { justProgram, Refusal, ROOT, sha256 } from "./check.mjs";

const TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SUM = /^([0-9a-f]{64}) [ *](\S+)$/;
const USAGE = "usage: pin [--check] <api|app|ios> <tag> <folder> [<deploy dir>]";

// The files of a release the list names, by the key of its block that holds each, and whether that
// key names the file as well as its sum.
export const FILES = {
  api: (tag) => [
    { key: "binary", name: `api_${tag}_linux_amd64`, named: true },
    { key: "dockerfile", name: "Dockerfile", named: false },
  ],
  app: (tag) => [{ key: "archive", name: `app_${tag}.tar.gz`, named: true }],
  ios: (tag) => [
    { key: "archive", name: `app-ios_${tag}.tar.gz`, named: true },
    { key: "site", name: `app_${tag}.tar.gz`, named: true },
  ],
};

// The lines of a SHA256SUMS, by the file each names.
export function sumsOf(text) {
  return new Map(text.split("\n").filter(Boolean).map((line) => {
    const found = SUM.exec(line);
    if (!found) throw new Refusal(`SHA256SUMS has a line that names no sum and file: ${line}`);
    return [found[2], found[1]];
  }));
}

// The list with repo's block raised to the release whose files are in folder.
export function pinned(list, repo, tag, folder) {
  if (!Object.hasOwn(FILES, repo)) throw new Refusal(`not a repository the list deploys: ${repo}`);
  if (!TAG.test(tag)) throw new Refusal(`not a release's tag: ${tag}`);
  const block = list?.[repo];
  if (typeof block !== "object" || block === null || Array.isArray(block)) throw new Refusal(`the list has no block ${repo}: the first release of ${repo} goes into it by hand`);
  let text;
  try {
    text = fs.readFileSync(path.join(folder, "SHA256SUMS"), "utf8");
  } catch {
    throw new Refusal(`${repo} ${tag}: no SHA256SUMS in ${folder}`);
  }
  const sums = sumsOf(text);
  const next = structuredClone(list);
  next[repo].release = tag;
  for (const { key, name, named } of FILES[repo](tag)) {
    const want = sums.get(name);
    if (!want) throw new Refusal(`${repo} ${tag}: its SHA256SUMS lists no ${name}`);
    const file = path.join(folder, name);
    if (!fs.existsSync(file)) throw new Refusal(`${repo} ${tag}: ${name} is not in ${folder}`);
    if (sha256(file) !== want) throw new Refusal(`${repo} ${tag}: ${name} in ${folder} is not the file its SHA256SUMS lists`);
    next[repo][key] = { ...(named ? { name } : {}), sha256: want };
  }
  // A release from before the app for iOS raises the site alone.
  return repo === "app" && next.ios?.release && sums.has(FILES.ios(tag)[0].name) ? pinned(next, "ios", tag, folder) : next;
}

// deploy-check of the repository's list, by the just that runs the recipe: whether it passed.
const deployCheck = () => spawnSync(justProgram(process.env.INFRA_JUST), ["-f", path.join(ROOT, "justfile"), "deploy-check"], { stdio: "inherit" }).status === 0;

// The list in deployDir raised and written, then held to check when one is given, and put back as
// it was when the check fails; what it now names of repo.
export function pin(repo, tag, folder, deployDir = path.join(ROOT, "deploy"), check = null) {
  const file = path.join(deployDir, "production.json");
  // Read once: what the check's refusal puts back is what was read.
  let before;
  try {
    before = fs.readFileSync(file);
  } catch {
    throw new Refusal(`the deployment's list is not there: ${file}`);
  }
  let list;
  try {
    list = JSON.parse(before.toString("utf8"));
  } catch (error) {
    throw new Refusal(`the deployment's list is not JSON: ${error.message}`);
  }
  const next = pinned(list, repo, tag, folder);
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  if (check && !check()) {
    fs.writeFileSync(file, before);
    throw new Refusal(`deploy-check refused the list raised to ${repo} ${tag}; it is as it was`);
  }
  const line = (block) => `${block} ${tag}: ${FILES[block](tag).map(({ key }) => `${key} ${next[block][key].sha256}`).join(", ")}`;
  if (repo !== "app" || !next.ios) return line(repo);
  if (next.ios.release === tag) return `${line("app")}; ${line("ios")}`;
  return `${line("app")}; ${next.ios.release ? `the release has no app for iOS, which stays ${next.ios.release}` : "the list names no release of the app for iOS, and just pin-ios names the first"}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const checked = process.argv[2] === "--check";
  const args = process.argv.slice(checked ? 3 : 2);
  try {
    if (args.length < 3 || args.length > 4) throw new Refusal(USAGE);
    console.log(`pin: ${pin(args[0], args[1], path.resolve(args[2]), args[3] ? path.resolve(args[3]) : undefined, checked ? deployCheck : null)}`);
  } catch (error) {
    console.error(error instanceof Refusal ? `pin: ${error.message}` : error);
    process.exitCode = 1;
  }
}
