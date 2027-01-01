// ios-rehearsal: the signature of the app for iOS with no secret and no word from Apple, for a pull
// request: a certificate, its key and an App Store profile made here for a team there is none of, and
// ios-mac.mjs's own ready and sign on the app it built.
//
//   node tools/deploy/ios-rehearsal.mjs <files> <work>
//
// It shows that macOS takes the three in the form the secrets have them, that codesign signs every
// part of the app and that the rights read back are the ones asked. It cannot show that Apple takes
// the app: such a signature opens on no device, and nothing here is sent anywhere. What it made goes
// with it, the signed app too.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { entitlementsOf, plistOf, ready, sign, TOOLS } from "./ios-mac.mjs";
import { buildOf, Refusal, sayer } from "./testflight.mjs";

const TEAM = "REHEARSAL0";
const OPENSSL = "/usr/bin/openssl";
const DAY = 24 * 60 * 60_000;

function openssl(args) {
  const done = spawnSync(OPENSSL, args, { encoding: "utf8" });
  if (done.error || done.status !== 0) throw new Refusal(`openssl ${args[0]} failed: ${done.error?.message ?? done.stderr.trim()}`);
}

// The three secrets of ios-mac.mjs, as variables of the environment, in the forms Apple's files have.
// `profile` changes the profile's values: the tests ask for a wrong one so.
export function throwaway({ dir, bundleId, team = TEAM, days = 200, now = new Date(), profile = (values) => values }) {
  const at = (name) => path.join(dir, name);
  // The two marks after the usage of the key are Apple's own, of a certificate for distribution.
  fs.writeFileSync(
    at("request.cnf"),
    `[req]
distinguished_name=who
prompt=no
x509_extensions=marks
[who]
CN=Apple Distribution: Rehearsal (${team})
OU=${team}
O=Rehearsal
C=US
[marks]
basicConstraints=critical,CA:false
keyUsage=critical,digitalSignature
extendedKeyUsage=critical,codeSigning
subjectKeyIdentifier=hash
1.2.840.113635.100.6.1.7=critical,DER:0500
1.2.840.113635.100.6.1.4=critical,DER:0500
`,
  );
  openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", at("key.pem"), "-out", at("certificate.pem"), "-days", String(days), "-config", at("request.cnf")]);
  const certificate = new crypto.X509Certificate(fs.readFileSync(at("certificate.pem"))).raw;
  const values = profile({
    ApplicationIdentifierPrefix: [team],
    CreationDate: now,
    DeveloperCertificates: [certificate],
    Entitlements: { ...entitlementsOf({ team, bundleId }), "keychain-access-groups": [`${team}.*`] },
    ExpirationDate: new Date(now.getTime() + days * DAY),
    Name: "Rehearsal",
    Platform: ["iOS"],
    TeamIdentifier: [team],
    TeamName: "Rehearsal",
    UUID: crypto.randomUUID(),
    Version: 1,
  });
  fs.writeFileSync(at("profile.plist"), plistOf(values));
  openssl(["smime", "-sign", "-binary", "-nodetach", "-signer", at("certificate.pem"), "-inkey", at("key.pem"), "-outform", "der", "-in", at("profile.plist"), "-out", at("profile.der")]);
  return {
    IOS_CERTIFICATE: certificate.toString("base64"),
    IOS_CERTIFICATE_KEY: fs.readFileSync(at("key.pem"), "utf8"),
    IOS_PROFILE: fs.readFileSync(at("profile.der")).toString("base64"),
  };
}

export function rehearse({ files, work, tools = TOOLS, say = () => {} }) {
  const { bundleId } = buildOf(path.join(files, "build.json"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ios-rehearsal-"));
  try {
    const env = throwaway({ dir, bundleId });
    ready({ files, tools, env, say });
    sign({ files, work, ipa: path.join(dir, "App.ipa"), tools, env, say });
    say("the signature is rehearsed by a certificate thrown away; whether Apple takes the app, only a real one shows");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  try {
    if (args.length !== 2) throw new Refusal("usage: ios-rehearsal <files> <work>");
    rehearse({ files: path.resolve(args[0]), work: path.resolve(args[1]), say: sayer("ios") });
  } catch (error) {
    console.error(error instanceof Refusal ? `ios-rehearsal: ${error.message}` : error);
    process.exit(1);
  }
}
