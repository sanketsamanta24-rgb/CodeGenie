export function normalizeGitHubRepository(value) {
  if (typeof value !== "string" || value.length > 200) {
    throw Object.assign(
      new Error("Enter a GitHub repository name or URL."),
      { status: 400 }
    );
  }

  const input = value.trim();

  const m = /^(?:https:\/\/github\.com\/)?([a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9._-]+)\/?$/i.exec(input);

  if (!m || /^\.+$/.test(m[1].split("/")[1])) {
    throw Object.assign(
      new Error(
        "Use owner/repository or https://github.com/owner/repository."
      ),
      { status: 400 }
    );
  }

  return m[1];
}