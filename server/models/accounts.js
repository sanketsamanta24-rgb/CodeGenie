import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { Account } from './mongo.js';

const googleFallbackAccounts = new Map();

export async function getAccounts() {
  return Account.find({}).select('+salt +hash').lean();
}

export async function addAccount(account) {
  try {
    await Account.create({ ...account, email: account.email.toLowerCase() });
  } catch (error) {
    if (error?.code === 11000) throw Object.assign(new Error('An account already exists for this email.'), { status: 409 });
    throw error;
  }
}

export async function linkGoogleAccount({ sub, email, name }) {
  email = String(email).trim().toLowerCase();
  if (mongoose.connection.readyState !== 1) {
    const existing = googleFallbackAccounts.get(email);
    if (existing) {
      if (existing.googleSub && existing.googleSub !== sub) {
        throw Object.assign(new Error('This email is already linked to another Google account.'), { status: 409 });
      }
      return existing;
    }
    const account = {
      email,
      name: String(name || email).trim().slice(0, 100),
      googleSub: sub,
      salt: '',
      hash: '',
    };
    googleFallbackAccounts.set(email, account);
    return account;
  }
  const account = await Account.findOne({ email });
  if (account) {
    if (account.googleSub && account.googleSub !== sub) throw Object.assign(new Error('This email is already linked to another Google account.'), { status: 409 });
    account.googleSub = sub;
    await account.save();
    return account.toObject();
  }
  const salt = randomBytes(16).toString('hex');
  try {
    const created = await Account.create({ email, name, salt, hash: randomBytes(64).toString('hex'), googleSub: sub });
    return created.toObject();
  } catch (error) {
    if (error?.code === 11000) throw Object.assign(new Error('This Google account is already linked.'), { status: 409 });
    throw error;
  }
}

export async function changeName(email, name) {
  await Account.updateOne({ email: email.toLowerCase() }, { $set: { name } });
}
