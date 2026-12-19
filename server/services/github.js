import { safeFile, fail } from "./projects.js";
import { reviewCode } from "./review.js";
export async function github(user, b) {
  if (!user) fail("Sign in first.", 401);
  const { repo, token, branch, action } = b;
  if (
    typeof repo !== "string" ||
    !/^[-\w]+\/[\w.-]+$/.test(repo) ||
    /^\.+$/.test(repo.split("/")[1]) ||
    typeof token !== "string" ||
    !token.trim()
  )
    fail("Enter owner/repository and a GitHub token.");
  if (
    typeof branch !== "string" ||
    !/^[-\w.]+(?:\/[-\w.]+)*$/.test(branch) ||
    branch.includes("..") ||
    branch.split("/").includes(".")
  )
    fail("Invalid branch.");
  async function call(path, body, method = body ? "POST" : "GET") {
    let r;
    try {
      r = await fetch("https://api.github.com/repos/" + repo + (path ? "/" + path : ""), {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        headers: {
          Authorization: "Bearer " + token.trim(),
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      fail("GitHub connection failed. Check repository and network.", 502);
    }
    if (r.status === 404)
      fail(path ? "GitHub 404. Check repository access and the exact branch name. Use Check repository first." : "GitHub 404. Check owner/repository and whether your token can access this repository.",404);
    if (r.status === 401) fail("GitHub rejected the token. Check its expiry or replace it.",401);
    if (r.status === 403) fail("GitHub denied access. Check token permissions, branch protection and rate limits.",403);
    if (r.status === 409) fail("GitHub conflict. For an empty repository, commit a README first. Otherwise refresh history.",409);
    if (!r.ok)
      fail(
        "GitHub " +
          r.status +
          " — " +
          (await r.json().catch(() => ({}))).message,
        400,
      );
    return r.json();
  }
  if (action === "check") {
    const meta = await call("");
    return { name: meta.full_name, defaultBranch: meta.default_branch, archived: !!meta.archived };
  }
  if (action === "pr" && (!b.title?.trim() || !b.base?.trim() || b.base === branch))
    fail("Enter a title and a target branch different from the source.");
  if (action === "pulls")
    return {
      pulls: (await call("pulls")).map(({ number, title, html_url }) => ({
        number,
        title,
        url: html_url,
      })),
    };
  if (action === "pr" && b.title?.trim() && b.base && b.base !== branch) {
    const pr = await call("pulls", {
      head: branch,
      base: b.base,
      title: b.title,
    });
    return { url: pr.html_url };
  }
  if (
    action === "comment" &&
    Number.isSafeInteger(b.number) &&
    b.text?.trim()
  ) {
    const comment = await call("issues/" + b.number + "/comments", {
      body: b.text,
    });
    return { url: comment.html_url };
  }
  if (action === "history")
    return {
      history: (
        await call("commits?per_page=10&sha=" + encodeURIComponent(branch))
      ).map((c) => ({ sha: c.sha, message: c.commit.message })),
    };
  const head = await call("git/ref/heads/" + branch);
  const sha = head.object.sha;
  if (action === "branch" && /^[-\w]+$/.test(b.name)) {
    await call("git/refs", { ref: "refs/heads/" + b.name, sha });
    return { branch: b.name };
  }
  const commit = await call("git/commits/" + sha);
  const base_tree = commit.tree.sha;
  if (action === "import") {
    const tree = await call("git/trees/" + base_tree + "?recursive=1");
    const blobs = tree.tree.filter((i) => i.type === "blob");
    const selected = blobs.filter(
      (i) =>
        safeFile(i.path) &&
        i.mode === "100644" &&
        /\.(js|mjs|jsx|ts|tsx|py|c|h|hpp|cpp|cc|java|html?|css|json|md|txt|yml|yaml|xml|svg)$/i.test(
          i.path,
        ),
    );
    if (
      tree.truncated ||
      !selected.length ||
      selected.length > 60 ||
      selected.reduce((n, i) => n + i.size, 0) > 2000000
    )
      fail(
        "Import supports 1–60 regular source files up to 2 MB. Use a local folder for larger projects.",
      );
    const files = {};
    for (const i of selected) {
      const blob = await call("git/blobs/" + i.sha);
      try {
        files[i.path] = new TextDecoder("utf-8", { fatal: true }).decode(
          Buffer.from(blob.content, "base64"),
        );
      } catch {
        fail("Unsupported file encoding.");
      }
    }
    return { files, sha, skipped: blobs.length - selected.length };
  }
  if (action === "push" && b.message?.trim()) {
    if (sha !== b.sha)
      fail("Remote branch changed. Check history before committing.", 409);
    const entries = Object.entries(b.files || {});
    if (!entries.length || entries.length > 60) fail("Select 1–60 text files.");
    const tree = entries.map(([path, content]) => {
      if (
        !safeFile(path) ||
        typeof content !== "string" ||
        /^data:.*;base64,/.test(content) ||
        reviewCode(content, "").findings.some(
          (f) => f.title === "Possible hard-coded credential",
        )
      )
        fail("Remove binary files, credentials and unsafe paths.");
      return { mode: "100644", type: "blob", path, content };
    });
    const next = await call("git/trees", { base_tree, tree });
    if (next.sha === base_tree) fail("No remote changes to commit.");
    const c = await call("git/commits", {
      message: b.message,
      parents: [sha],
      tree: next.sha,
    });
    await call(
      "git/refs/heads/" + branch,
      { sha: c.sha, force: false },
      "PATCH",
    );
    return { sha: c.sha };
  }
  fail("Check the requested action and required fields.");
}