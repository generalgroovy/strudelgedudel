import assert from "node:assert/strict";
import { createReadStream, readFileSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const tag = "v" + pkg.version, sha = process.env.GITHUB_SHA, repo = process.env.GITHUB_REPOSITORY;
assert.match(sha || "", /^[a-f0-9]{40}$/);
assert.equal(repo, "generalgroovy/strudelgedudel");
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
assert.equal(JSON.parse(gh("repo", "view", repo, "--json", "isPrivate")).isPrivate, true);
const release = JSON.parse(gh("release", "view", tag, "--repo", repo, "--json", "isDraft,targetCommitish,tagName"));
assert.equal(release.isDraft, true, "Upload only to the prepared private draft release");
assert.equal(release.targetCommitish, sha, "Release must target this exact tested commit");
assert.equal(release.tagName, tag);
if (process.argv.includes("--check")) process.exit(0);

const platform = process.platform, arch = process.arch;
assert.ok(["win32", "linux"].includes(platform));
const base = pkg.name + "-" + pkg.version + "-" + platform + "-" + arch;
const files = platform === "win32" ? [base + ".zip"] : [base + ".deb", base + ".tar.gz"];
const directory = ".local/release", bundle = pkg.name + "-" + platform + "-" + arch;
const digest = data => createHash("sha256").update(data).digest("hex");
const asar = digest(readFileSync(join(".local/packages", bundle, "resources/app.asar")));
const portable = join(directory, files.at(-1));
assert.equal(digest(execFileSync("tar", ["-xOf", portable, bundle + "/resources/app.asar"],
  { maxBuffer: 64 * 1024 * 1024 })), asar, "Portable archive contains the tested application");
if (platform === "linux") assert.equal(digest(readFileSync("/opt/strudelgedudel/resources/app.asar")), asar,
  "Installed Debian package matches the tested bundle");
const manifest = { version: pkg.version, commit: sha, platform, arch, asar, files: [] };
for (const name of files) {
  const path = join(directory, name), hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  manifest.files.push({ name, size: statSync(path).size, sha256: hash.digest("hex") });
}
const proof = join(directory, base + ".json");
writeFileSync(proof, JSON.stringify(manifest, null, 2) + "\n");
gh("release", "upload", tag, "--repo", repo, ...files.map(file => join(directory, file)), proof, "--clobber");
console.log("Uploaded verified " + platform + " packages and checksum manifest to the private draft.");
