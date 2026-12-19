import { MONGODB_URI } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../models/mongo.js';

if (!MONGODB_URI || /[<>]/.test(MONGODB_URI)) {
  console.error('Set MONGODB_URI in server/.env and replace all placeholders.');
  process.exitCode = 1;
} else {
  try {
    const connection = await connectDatabase(MONGODB_URI, { autoIndex: false, autoCreate: false });
    await connection.db.command({ ping: 1 });
    console.log('MongoDB ping OK. Database:', connection.name);
    if (connection.name !== 'codegenie') console.warn('Check the database name in your URI. The recommended name is codegenie.');
  } catch (error) {
    console.error(error.code === 18 || error.code === 8000
      ? 'Check your database username and URL-encoded password.'
      : 'MongoDB connection failed. Check the URI, cluster status, IP access list and network.');
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
