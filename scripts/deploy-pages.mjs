// Publish site/ to the gh-pages branch of a GitHub repository.
// The branch is replaced each time (one commit, no history), so the repository does
// not grow by 70+ MB on every data update.
//
// Run: node scripts/deploy-pages.mjs --repo=<owner>/<name> --email=<commit email>
//   --email  use your GitHub noreply address (<id>+<user>@users.noreply.github.com) to keep
//            your personal email out of the public commit.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "site");
const flag = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const repo = flag("repo");
const email = flag("email");
if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !email)
  throw new Error("Usage: node scripts/deploy-pages.mjs --repo=<owner>/<name> --email=<commit email>");
if (!existsSync(path.join(site, "index.html")) || !existsSync(path.join(site, "haiti.pmtiles")))
  throw new Error("site/ is not built. Run: node scripts/build-site.mjs --url=...");

const git = (...args) => execFileSync("git", args, { cwd: site, stdio: "inherit" });
rmSync(path.join(site, ".git"), { recursive: true, force: true });
try {
  git("init", "-q", "-b", "gh-pages");
  git("add", "-A");
  git(
    "-c", "user.name=haiti-map",
    "-c", `user.email=${email}`,
    "commit", "-q", "-m", "Publish map files and demo",
  );
  git("push", "--force", `https://github.com/${repo}.git`, "gh-pages");
} finally {
  rmSync(path.join(site, ".git"), { recursive: true, force: true });
}
const [owner, name] = repo.split("/");
console.log(`Pushed. Once GitHub Pages is on for the gh-pages branch: https://${owner.toLowerCase()}.github.io/${name}/`);
