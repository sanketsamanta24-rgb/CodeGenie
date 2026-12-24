# Code Genie • Windows setup

Use a separate folder. Keep the original project and its server/data private and backed up.
Install Node.js 24 and npm. Open the extracted code-genie folder in VS Code and run PowerShell here (the folder with package.json, client and server).

```powershell
npm ci
npm run setup
# Set MONGODB_URI in server/.env before continuing
npm run check:db
npm run dev
```

Open http://localhost:5173 in Chrome or Edge. API health check: http://localhost:4000/api/health.
Setup installs the client dependencies and the server dependencies (including Mongoose), then creates server/.env only when missing. Restart npm run dev after editing settings.
Use npm run build and npm test from the same root for checks. If PowerShell blocks npm.ps1, use npm.cmd instead of npm.

## MongoDB Atlas setup

Code Genie is a MERN application and the server requires MongoDB. This build supports MongoDB Atlas with Mongoose for accounts, personal projects, team workspaces, invitations, shared-project permissions, Code Lab workspace activity and repository snapshots.

1. In MongoDB Atlas, create or select a cluster and create a database user with read/write access to the Code Genie database.
2. In Network Access, allow the IP address of the computer/server running Code Genie. Avoid opening access to every IP for a production deployment.
3. Select Connect → Drivers → Node.js and copy the connection string.
4. Open `server/.env` and set `MONGODB_URI` to that string. Replace the username, password and cluster host with your Atlas values, and use `codegenie` as the database name. URL-encode special characters in the database password.
5. Keep `server/.env` private. Never paste the URI into chat, commit it to Git, or include it in a ZIP shared publicly. `.env` is ignored by Git.
6. Start Code Genie with `npm run dev`. The API starts only after MongoDB connects successfully.

MongoDB Compass is optional: connect it using the same Atlas URI to inspect the `accounts`, `projects`, `collaborationworkspaces` and `legacyworkspaces` collections. Compass is a database viewer/manager; Atlas hosts the database.

## Settings and GitHub links

Copy your private Google and Gemini settings from the old server/.env into the new one locally if needed. Keep the new MONGODB_URI. Rotate any keys previously shared. The check:db command connects and pings the configured database without displaying credentials.

In Dashboard → Repositories, save a GitHub link (owner/repository). Dashboard → Pull Requests opens GitHub Compare or the pull request list. Push your branch first. Local status updates only change Code Genie records. The dashboard count covers local records only.

## Existing data migration

Before migration, make a backup copy of the original project’s `server/data` folder. Copy that backed-up `server/data` folder into the updated project’s `server/data` folder (the download intentionally does not contain your private account/project data). Set `MONGODB_URI` in `server/.env`, install dependencies, then run:

```powershell
npm run migrate:mongodb --prefix server
```

The migration is safe to rerun: it inserts only records that do not already exist. It imports accounts, personal projects, collaboration workspaces and the recognized default Personal Workspace Code Lab activity/snapshots from the legacy JSON store. Original JSON files are not deleted. Non-default Code Lab workspace activity files under `server/data/workspaces` may use custom scope names that cannot be reconstructed from their hashed filenames; those unrecognized files are retained instead of being assigned to an account by guesswork. Keep the backup until you have verified your data in Atlas/Compass.

Sessions remain in memory and expire after 12 hours; signing in again after a server restart is expected. Old browser-only drafts cannot be reconstructed from server files.

## Personal Workspace

Click Personal Workspace to reach My files. Create a project or import files, a folder or ZIP. Click a filename to resume editing. Auto Save targets the account on this Code Genie server. Wait for Workspace saved before closing. File → Save All syncs manually. If there is a version conflict, export a ZIP before reopening the server copy. Browser backups are device-local and can remain after logout. Use a private browser profile on shared machines. No hosted cloud account or database is provisioned. Back up server/data. This is a local single-server development build.

To also save on the laptop use File → Save to laptop folder, choose an empty destination and approve writes. Save As links the active file to a chosen location for this editor session. Disk saving is explicit. Matching files may be overwritten. Deleted files are not removed from disk. Other browsers can use Export Project (ZIP). Supported projects use UTF-8 source and selected media assets, up to 300 entries and 5 MB including snapshots and review history. Use letters A-Z, digits, dots, dashes and underscores in paths. Avoid secrets, build outputs and dependencies. Check skipped files before editing.

## Team collaboration

Open Dashboard → Team Members from your Personal Workspace. Create a team workspace, or join one with an invitation link/code. Owners and admins can generate direct-join links or links that require approval; links expire after seven days and can be revoked. Owners can assign Admin, Editor or Viewer roles. Share only the personal projects you select: private projects remain private by default. Shared projects appear under My files → Shared with me. Editors can save changes to the same project; Viewers and members with the Viewer role are read-only. Project revisions prevent an older save from silently replacing a newer version. If a conflict appears, reopen the latest project version before continuing. Workspace membership, invitations and activity are stored in MongoDB.

## Execution

HTML/CSS and linked browser JavaScript run in the preview. For DOM scripts run index.html. Guests can edit and review code, and preview HTML/CSS/JS only.
For signed-in Python, C, C++, Node.js or Java, install Docker Desktop with Linux containers, start it and run the following once.

```powershell
docker pull python:3.12-slim
docker pull gcc:14
docker pull node:22-bookworm-slim
docker pull eclipse-temurin:21-jdk
```

Use F5 or Run. Provide input in View → Output before running. Runner limits include 60 files, 250,000 characters and a timeout. C/C++ compiles one source entry with included headers. The project console supports help, ls, pwd, cd, cat, clear, run, python main.py, gcc main.c, g++ main.cpp and node main.js. It does not expose an unrestricted laptop shell. Leave RUNNER_MODE=docker. Never expose trusted-local to untrusted users or projects.

For Node frontend/backend projects open Terminal → Start Node terminal. Internet, cross-origin isolation and browser access to WebContainers are required. Use npm install then your package scripts, e.g. npm run dev, and open the port link. Use Ctrl+C to stop. Use Import terminal edits before leaving to copy supported text changes back. It excludes dependencies, dotfiles and deletions. Only install packages you trust. If startup times out, the project console remains available. This does not run arbitrary native system tools. For Code Genie itself use the Windows setup above.

## Connections

* Google login: configure a web OAuth client with JavaScript origin http://localhost:5173 and authorised redirect URI http://localhost:4000/api/auth/google/callback. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env. Use the same hostname throughout. Enable your test account if required by your consent screen. Email registration and guest access work without OAuth. Email password recovery is not configured.
* Gemini: set GEMINI_API_KEY and GEMINI_MODEL to an available text model in your account. Analyze sends the active file to Gemini when configured. Without access, the panel labels local checks. The score is an estimate. Run → Generate documentation downloads Markdown. Dashboard → Documentation accepts pasted source. Documentation needs live Gemini access. Never submit secrets. Quotas and charges depend on your provider.
* GitHub: open a personal project → Source Control. Supply owner/repository, an existing branch with at least one commit, and a fine-grained token limited to that repository. Enable Contents read/write and Pull requests read/write as needed. The token goes through your own server and leaves the panel when you switch tabs. Load history, check the remote branch and select text files before Commit & push selected. This updates matching paths without remote deletions. Use a new branch for changes. Import branch files replaces current files after confirmation (up to 60 regular source files, 2 MB). It is a source import, not a full clone. Back up first. Pull Requests lists open GitHub PRs and supports creating PRs and discussion comments. Code Comments stores personal file/line notes. Dashboard repository snapshots and older local request records are separate from GitHub.
* Use only your own trusted server. No deployment, repository write or account registration on external services was performed.

## Checks

Run `npm test` after setting a separate test-only Atlas URI in the `MONGODB_URI_TEST` environment variable. Database-backed integration tests are skipped when that variable is absent. Never use your production database for tests. Run `npm run build` to validate the client production bundle. Do not point tests or migration at a production database. External Google, GitHub and Gemini credentials are optional and are not configured by this project.


## Code Genie PWA (Desktop installation and updates)

The client is configured as a Progressive Web App (PWA).

### Local testing
1. Run `cd client`.
2. Run `npm install` (if dependencies are not installed).
3. Run `npm run build`.
4. Run `npm run preview` and open the local preview URL in Chrome or Edge.
5. Use the install icon in the browser address bar, or the **Get Code Genie for Desktop** card inside the site.

Service workers require HTTPS in production. `localhost` is also allowed for local development. The Vite development server does not emit the production service worker; test PWA behavior using `npm run build` followed by `npm run preview`.

### Deploying updates
1. Make UI or feature changes in the existing React client (`client/src`).
2. Run `npm run build` and verify the production preview.
3. Deploy the updated client build to Vercel.
4. The service worker precache list is generated from the build output, including the new hashed JavaScript and CSS files.
5. When an installed app opens, it checks for a new service worker. While it remains open, it checks approximately once per hour.
6. When a new worker is ready, the app shows **Code Genie update available**. The user should save work and press **Update now**. The new worker activates and the app reloads.

### Important update behavior
- The installed PWA uses the same React application as the website. Do not maintain a separate desktop UI.
- New pages, styles and components included in the Vite build are included in the next PWA release automatically.
- API requests are deliberately not cached; they continue to use the live backend.
- A PWA cannot force an update to interrupt a user or guarantee an instant alert while the app is closed. This implementation detects updates when the app is open / checked by the browser and asks the user to apply them.
- Native push notifications while the app is closed require a separate Web Push subscription flow, notification permission, VAPID keys and backend push service. That is not enabled by this client-only PWA setup.
- Desktop installation availability depends on browser and operating system support. PWA installation does not create a Windows `.exe` installer.
