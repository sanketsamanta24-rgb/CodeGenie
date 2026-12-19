import { createHash } from 'node:crypto';
import { LegacyWorkspace } from '../models/mongo.js';

import {
  normalizeGitHubRepository
} from "./repository-management.js";


const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};

function clean(value, max = 120) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max
  ) {
    fail("Missing or overly long field.");
  }

  return value.trim();
}

const hash = key =>
  createHash("sha256").update(key).digest("hex");

async function save(key, ownerEmail, data) {
  await LegacyWorkspace.findOneAndUpdate(
    { key, ownerEmail: ownerEmail.toLowerCase() },
    { $set: { data } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

let queue = Promise.resolve();

export function workspace(
  user,
  body,
  completedReview = false
) {
  const job = queue.then(async () => {

    if (!user?.email) {
      fail("Sign in first.", 401);
    }

    const scope = body?.workspace;

    const id = hash(
      JSON.stringify([
        user.email.toLowerCase(),
        clean(scope?.type),
        clean(scope?.name)
      ])
    );

    const stored = await LegacyWorkspace.findOne({ key: id, ownerEmail: user.email.toLowerCase() }).lean();
    const data = stored?.data || { repositories: [], pullRequests: [], members: [], reviews: 0, activity: [], comments: [], snapshots: {} };
    data.snapshots ||= {};

    const date = new Date().toISOString();

    const log = text => {
      data.activity.unshift({ text, date });

      data.activity.length = Math.min(
        10,
        data.activity.length
      );
    };

    if (completedReview) {
      data.reviews++;
      log("Gemini review completed");
    } else {
      switch (body.action) {

        // LOAD WORKSPACE
        case "load":
          return data;

        // REPOSITORY AND SNAPSHOT
        case "repo":
        case "push":
        case "download": {
          const name = clean(body.name);

          if (
            !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)
          ) {
            fail(
              "Start with a letter or number. Use letters, numbers, dots, dashes or underscores."
            );
          }

          const key = name.toLowerCase();

          const snapshotKey = hash(key);

          let repo = data.repositories.find(
            r => r.name.toLowerCase() === key
          );

          if (body.action === "download") {
            if (!repo?.snapshot || !data.snapshots[snapshotKey]) {
              fail("No snapshot available.", 404);
            }

            return data.snapshots[snapshotKey];
          }

          if (repo && body.action === "repo") {
            fail(
              "This repository already exists.",
              409
            );
          }

          if (!repo) {
            repo = {
              name,
              branch: clean(body.branch || "main"),
              language: clean(body.language || "Text"),
              status: "Created"
            };

            data.repositories.unshift(repo);
          }

          if (body.action === "push") {
            const files = body.files;

            if (
              !files ||
              typeof files !== "object" ||
              Array.isArray(files) ||
              !Object.keys(files).length ||
              Object.keys(files).length > 300 ||
              Buffer.byteLength(JSON.stringify(files)) > 500000
            ) {
              fail(
                "Push requires 1–300 files under 500 KB in total."
              );
            }

            for (const [filename, content] of Object.entries(files)) {
              if (
                typeof content !== "string" ||
                filename.length >= 180 ||
                filename.split("/").some(
                  part =>
                    !/^[\w.-]+$/.test(part) ||
                    [
                      ".",
                      "..",
                      "__proto__",
                      "prototype",
                      "constructor",
                      ".git"
                    ].includes(part) ||
                    /^\.env($|\.)/i.test(part)
                )
              ) {
                fail(
                  "Remove unsafe paths or .env files before pushing."
                );
              }
            }

            data.snapshots[snapshotKey] = { files };

            repo.snapshot = true;
            repo.status = "Saved";
          }

          repo.updated = date;

          log(
            (
              body.action === "push"
                ? "Pushed snapshot to "
                : "Created repository "
            ) + repo.name
          );

          break;
        }

        // SAVE GITHUB LINK
        case "link-repository": {
          const name = clean(body.name);

          const repo = data.repositories.find(
            r => r.name === name
          );

          if (!repo) {
            fail(
              "Repository not found in this workspace.",
              404
            );
          }

          const fullName = normalizeGitHubRepository(
            body.githubRepo
          );

          if (
            data.repositories.some(
              r =>
                r !== repo &&
                r.github?.repo?.toLowerCase() ===
                  fullName.toLowerCase()
            )
          ) {
            fail(
              "This GitHub address is already saved for another repository.",
              409
            );
          }

          repo.github = {
            repo: fullName
          };

          repo.updated = date;

          log(
            "Saved GitHub link for " +
            repo.name +
            " → " +
            fullName
          );

          break;
        }

        // DISABLE DIRECT GITHUB DELETION
        case "delete-github-repository":
          fail(
            "Delete this repository in GitHub settings. Code Genie cannot delete remote repositories.",
            405
          );
          break;

        // REMOVE FROM CODE GENIE
        case "remove-repository": {
          const name = clean(body.name);

          const repo = data.repositories.find(
            r => r.name === name
          );

          if (!repo) {
            fail(
              "Repository not found in this workspace.",
              404
            );
          }

          if (body.confirmation !== repo.name) {
            fail(
              "Confirm the exact local repository name."
            );
          }

          data.repositories = data.repositories.filter(
            r => r !== repo
          );

          log("Removed repository " + repo.name);

          delete data.snapshots[hash(repo.name.toLowerCase())];
          await save(id, user.email, data);
          return data;
        }

        // TEAM MEMBERS
        case "member": {
          const email = clean(
            body.email,
            254
          ).toLowerCase();

          if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            email === user.email.toLowerCase() ||
            data.members.some(m => m.email === email)
          ) {
            fail("Enter a new teammate’s email.");
          }

          data.members.push({
            email,
            name: clean(body.name),
            role: clean(body.role),
            status: "Listed"
          });

          log(
            "Added teammate " +
            data.members.at(-1).name
          );

          break;
        }

        // UPDATE MEMBER ROLE
        case "role": {
          const member = data.members.find(
            m => m.email === body.email
          );

          if (!member) {
            fail("Team member missing.");
          }

          member.role = clean(body.role);

          break;
        }

        // PULL REQUEST
        case "pull": {
          const pr = {
            id: data.pullRequests.length + 1,
            title: clean(body.title, 500),
            author: user.name,
            branch: "Code Lab",
            status: "Open",
            date: date.slice(0, 10)
          };

          data.pullRequests.unshift(pr);

          log(
            "Opened request #" +
            pr.id +
            " · " +
            pr.title
          );

          break;
        }

        // PULL REQUEST STATUS
        case "status": {
          const pr = data.pullRequests.find(
            pr => pr.id === body.id
          );

          if (
            !pr ||
            pr.status !== "Open" ||
            !["Merged", "Closed"].includes(body.status)
          ) {
            fail("Request is no longer open.");
          }

          pr.status = body.status;

          log(
            "Marked request #" +
            pr.id +
            " as " +
            pr.status
          );

          break;
        }

        // CODE COMMENTS
        case "comment":
          data.comments.unshift({
            author: user.name,
            text: clean(body.text, 2000),
            file: "General discussion",
            time: date.slice(0, 10)
          });

          log("Added a comment");

          break;

        default:
          fail("Unknown workspace operation.");
      }
    }

    await save(id, user.email, data);

    return data;
  });

  queue = job.catch(() => {});

  return job;
}