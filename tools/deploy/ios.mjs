// ios: what the app for iOS is built from, out of the list, before a Mac is taken: everything of the
// build that needs no macOS runs here, on Linux, with the checks of the list's releases.
//
//   node tools/deploy/ios.mjs <folder> [<deploy dir>]
//
// <deploy dir> is deploy/ by default. Of the list's block ios it verifies both archives of the
// release, the project's and the site's, through check.mjs's releaseFile, holds the project to the
// very site named beside it and production/deployment.json to the address of the app's shell, and
// writes into <folder>, which must not be there yet:
//   build.json  the release, the project's archive by name, the Bundle ID, the app's name and
//               Google's client: the settings of the build;
//   the project's archive, packed as it came: an artifact of GitHub keeps no mode of a file, and
//               the project's script would no longer run;
//   web/        the page of the app, which the project's own scripts/shell.ts writes of the site and
//               of deployment.json.
// None of it is secret: the whole goes to the Mac as an artifact of the run (ios-mac.mjs).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { deploymentHolds, deploymentOfTheList, iosNamesHold, readList, Refusal, releaseFile, ROOT, SHELL_ORIGIN, unpackBuild, unpackIos } from "../deploy-check/check.mjs";

const USAGE = "usage: ios <folder> [<deploy dir>]";

export async function files({ folder, deployDir = path.join(ROOT, "deploy"), standIns = {}, log = () => {} }) {
  const { app, ios } = readList(path.join(deployDir, "production.json"));
  if (!ios?.release) throw new Refusal("the list names no release of the app for iOS: there is nothing to build");
  if (fs.existsSync(folder)) throw new Refusal(`${folder} is there already: the files of a build go into a folder of their own`);
  iosNamesHold(ios);
  const deploymentFile = path.join(deployDir, "production", "deployment.json");
  deploymentOfTheList(app, deploymentFile);
  if (ios.release !== app.release) log(`WARNING: the app for iOS is of app ${ios.release}, and the site of ${app.release}`);

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-ios-"));
  try {
    const archive = await releaseFile("app", ios.release, ios.archive.name, ios.archive.sha256, path.join(work, "release"), standIns);
    const site = await releaseFile("app", ios.release, ios.site.name, ios.site.sha256, path.join(work, "release"), standIns);
    const project = unpackIos(archive, ios, path.join(work, "project"));
    const build = unpackBuild(site, ios.site.name, path.join(work, "site"));
    deploymentHolds(build, deploymentFile, SHELL_ORIGIN);
    log(`app ${ios.release}: ${ios.archive.name} and ${ios.site.name} are verified, and go together`);

    fs.mkdirSync(folder, { recursive: true });
    const web = path.join(folder, "web");
    // The release's own script, of the archive verified above: it takes no package and no variable.
    const written = spawnSync(process.execPath, ["scripts/shell.ts", build, deploymentFile, web], { cwd: project, encoding: "utf8", env: {} });
    if (written.error) throw new Refusal(`scripts/shell.ts of ${ios.archive.name} cannot be run: ${written.error.message}`);
    if (written.status !== 0) throw new Refusal(`scripts/shell.ts of ${ios.archive.name} wrote no page: ${(written.stderr || written.stdout).trim()}`);
    for (const name of ["index.html", "deployment.json"]) {
      if (!fs.existsSync(path.join(web, name))) throw new Refusal(`scripts/shell.ts of ${ios.archive.name} wrote no ${name}`);
    }
    fs.copyFileSync(archive, path.join(folder, ios.archive.name));
    const settings = { release: ios.release, archive: ios.archive.name, bundleId: ios.bundleId, name: ios.name, googleClientId: ios.googleClientId };
    fs.writeFileSync(path.join(folder, "build.json"), `${JSON.stringify(settings, null, 2)}\n`);
    log(`${folder}: the project, its page and the settings of ${ios.bundleId}`);
    return settings;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// On a runner a line of warning is an annotation of the run too.
const say = (line) => {
  console.log(`ios: ${line}`);
  if (process.env.GITHUB_ACTIONS === "true" && line.startsWith("WARNING: ")) console.log(`::warning::${line.slice("WARNING: ".length)}`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  try {
    if (args.length < 1 || args.length > 2) throw new Refusal(USAGE);
    await files({ folder: path.resolve(args[0]), deployDir: args[1] ? path.resolve(args[1]) : undefined, log: say });
  } catch (error) {
    console.error(error instanceof Refusal ? `ios: ${error.message}` : error);
    process.exit(1);
  }
}
