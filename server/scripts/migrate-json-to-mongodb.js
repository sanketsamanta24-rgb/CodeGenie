import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { connectDatabase, disconnectDatabase, Account, Project, CollaborationWorkspace, LegacyWorkspace } from '../models/mongo.js';
import { DATA_DIR } from '../config/env.js';

const readJson = async (path, fallback) => {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
};
const sha = (value) => createHash('sha256').update(value).digest('hex');

await connectDatabase();
let counts = { accounts: 0, projects: 0, teamWorkspaces: 0, personalCodeLabWorkspaces: 0, legacyWorkspaceFilesRetained: 0 };
try {
  const accounts = await readJson(join(DATA_DIR, 'accounts.json'), []);
  const byFolder = new Map();
  for (const account of accounts) {
    const email = String(account.email || '').toLowerCase();
    if (!email) continue;
    await Account.updateOne({ email }, { $setOnInsert: { ...account, email } }, { upsert: true });
    byFolder.set(sha(email), email);
    counts.accounts++;
  }

  const projectsRoot = join(DATA_DIR, 'projects');
  if (existsSync(projectsRoot)) {
    for (const folder of await readdir(projectsRoot, { withFileTypes: true })) {
      if (!folder.isDirectory()) continue;
      const ownerEmail = byFolder.get(folder.name);
      if (!ownerEmail) continue;
      const ownerPath = join(projectsRoot, folder.name);
      for (const filename of await readdir(ownerPath)) {
        if (!filename.endsWith('.json')) continue;
        const item = await readJson(join(ownerPath, filename), null);
        if (!item?.id || !item?.project || !item?.name) continue;
        await Project.updateOne({ id: item.id, ownerEmail }, { $setOnInsert: { id: item.id, ownerEmail, name: item.name, revision: Number(item.revision) || 0, updated: Number(item.updated) || Date.now(), project: item.project } }, { upsert: true });
        counts.projects++;
      }
    }
  }

  const teamsRoot = join(DATA_DIR, 'collaboration');
  if (existsSync(teamsRoot)) {
    for (const filename of await readdir(teamsRoot)) {
      if (!filename.endsWith('.json')) continue;
      const item = await readJson(join(teamsRoot, filename), null);
      if (!item?.id || !item?.ownerEmail || !Array.isArray(item.members)) continue;
      await CollaborationWorkspace.updateOne({ id: item.id }, { $setOnInsert: {
        id: item.id, name: item.name, ownerEmail: item.ownerEmail.toLowerCase(), joinMode: 'both',
        members: item.members, requests: item.requests || [], invitations: item.invitations || [],
        sharedProjects: item.sharedProjects || [], activity: item.activity || [],
      } }, { upsert: true });
      counts.teamWorkspaces++;
    }
  }

  // The default Personal Workspace scope is a known app value, so its legacy hashed key can
  // be reconstructed from each account. Preserve snapshots in the same MongoDB document.
  const legacyRoot = join(DATA_DIR, 'workspaces');
  if (existsSync(legacyRoot)) {
    const filenames = new Set((await readdir(legacyRoot)).filter((name) => name.endsWith('.json')));
    const recognized = new Set();
    for (const email of byFolder.values()) {
      const key = sha(JSON.stringify([email, 'Personal', 'Personal Workspace']));
      const filename = `${key}.json`;
      if (!filenames.has(filename)) continue;
      const data = await readJson(join(legacyRoot, filename), null);
      if (!data) continue;
      data.snapshots ||= {};
      recognized.add(filename);
      for (const repo of data.repositories || []) {
        const snapshotName = `${key}-${sha(String(repo.name).toLowerCase())}.json`;
        if (!filenames.has(snapshotName)) continue;
        const snapshot = await readJson(join(legacyRoot, snapshotName), null);
        if (snapshot) data.snapshots[sha(String(repo.name).toLowerCase())] = snapshot;
        recognized.add(snapshotName);
      }
      await LegacyWorkspace.updateOne({ key, ownerEmail: email }, { $setOnInsert: { key, ownerEmail: email, data } }, { upsert: true });
      counts.personalCodeLabWorkspaces++;
    }
    counts.legacyWorkspaceFilesRetained = [...filenames].filter((name) => !recognized.has(name)).length;
  }
  console.log('Migration finished:', JSON.stringify(counts, null, 2));
  if (counts.legacyWorkspaceFilesRetained) console.warn('Some non-default legacy Code Lab workspace JSON files were retained in server/data/workspaces because their scope cannot be safely reconstructed from the old hashed filenames.');
} finally {
  await disconnectDatabase();
}
