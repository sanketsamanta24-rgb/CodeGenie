import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../models/mongo.js';

export const testDatabaseEnabled = Boolean(process.env.MONGODB_URI_TEST);
let connected = false;
export async function setupTestDatabase() {
  if (!testDatabaseEnabled) return false;
  const dbName = `codegenie_test_${process.pid}_${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  await connectDatabase(process.env.MONGODB_URI_TEST, { dbName });
  connected = true;
  return true;
}
export async function resetTestDatabase() {
  if (connected) await mongoose.connection.dropDatabase();
}
export async function closeTestDatabase() {
  if (connected) { await disconnectDatabase(); connected = false; }
}
