import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { addAccount, linkGoogleAccount } from "../models/accounts.js";

import mongoose from "mongoose";
import { Account } from "../models/mongo.js";

import nodemailer from "nodemailer";
import { randomInt, createHmac } from "node:crypto";

const EmailCode = mongoose.models.EmailCode || mongoose.model("EmailCode", new mongoose.Schema({
  _id: String, digest: String, remaining: Number, retryAt: Date,
  accountId: mongoose.Schema.Types.ObjectId,
  expiresAt: {type: Date, expires: 0},
}, {versionKey:false}));

function fail(message, status=400) {
  throw Object.assign(new Error(message), {status});
}
function mailConfig() {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g,"");
  if (!user || !pass) fail("Email delivery is not configured. Contact the administrator.",503);
  return {user,pass};
}
// Account alerts are best effort. An SMTP outage must not block a successful login.
async function accountMail(email,event) {
  if(!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD)return;
  const messages={
    welcome:["Welcome to Code Genie","Your account is ready. Open Personal Workspace to create a project or use Join a Workspace with an invitation code."],
    login:["New Code Genie sign-in","Someone signed in to your Code Genie account with a password. If this was not you, reset your Code Genie password now."],
    google:["Google sign-in to Code Genie","Your Google account was used to sign in to Code Genie. If this was not you, review your Google account activity and secure your account."],
    reset:["Your Code Genie password changed","Your password was reset and existing Code Genie sessions were closed. If this was not you, secure your email and reset your Code Genie password."]
  };
  try {
    const [subject,text]=messages[event];
    const config=mailConfig();
    const sender=nodemailer.createTransport({service:"gmail",auth:config,connectionTimeout:12000,greetingTimeout:12000,socketTimeout:20000});
    await sender.sendMail({from:{name:"Code Genie",address:config.user},to:{name:"",address:email},subject,
      text:text+"\n\nTime (UTC): "+new Date().toISOString()+"\nCode Genie"});
  }catch(err){console.warn("Account notification unavailable",event,err.code||"SMTP");}
}
function digest(id, code) {
  return createHmac("sha256", mailConfig().pass).update("code-genie-email:"+id+":"+code).digest("hex");
}
function address(body){
  const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : "";
  if (email.length>254 || !/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(email)) fail("Enter one valid email address.");
  return email;
}
export async function sendCode(body) {
  const email=address(body), purpose=body.purpose;
  if (!["signup","reset"].includes(purpose)) fail("Unknown code purpose.");
  const config=mailConfig();
  const account=await Account.findOne({email}).select("_id").lean();
  const id=purpose+":"+email;
  const code=String(randomInt(100000,1000000));
  const hash=digest(id,code);
  const now=Date.now();
  try {
    await EmailCode.updateOne({_id:id,retryAt:{$lte:new Date(now)}},
      {$set:{digest:hash,remaining:5,accountId:account?._id??null,retryAt:new Date(now+60000),expiresAt:new Date(now+600000)}},
      {upsert:true});
  } catch(err) {
    if(err.code===11000) fail("Wait 60 seconds before requesting another code.",429);
    throw err;
  }
  const signup=purpose==="signup";
  const eligible=signup?!account:!!account;
  const message=eligible
    ? "Your Code Genie "+(signup?"signup":"password reset")+" code is "+code+". It expires in 10 minutes. Never share this code."
    : signup?"This email is already registered. Sign in or use Forgot Password.":"No Code Genie account is registered with this email. You can sign up instead.";
  try {
    const transport=nodemailer.createTransport({service:"gmail",auth:config,connectionTimeout:12000,greetingTimeout:12000,socketTimeout:20000});
    await transport.sendMail({from:{name:"Code Genie",address:config.user},to:{address:email,name:""},
      subject:signup?"Code Genie account verification":"Code Genie password help",
      text:message+"\n\nIf you did not request this, ignore this message."});
  } catch(err) {
    await EmailCode.deleteOne({_id:id,digest:hash});
    console.warn("Email delivery failed",err.code||"SMTP");
    fail("Could not send email. Check Gmail settings and try again.",503);
  }
  return {ok:true};
}
async function consume(email,purpose,code){
  const invalid=()=>fail("Invalid or expired code. Use the latest code or request another.");
  if(typeof code!=="string"||!/^\d{6}$/.test(code)) invalid();
  const id=purpose+":"+email;
  const record=await EmailCode.findOneAndUpdate({_id:id,expiresAt:{$gt:new Date()},remaining:{$gt:0}},
    {$inc:{remaining:-1}},{new:true}).lean();
  if(!record || !timingSafeEqual(Buffer.from(record.digest,"hex"), Buffer.from(digest(id,code),"hex"))) invalid();
  const used=await EmailCode.findOneAndDelete({_id:id,digest:record.digest,expiresAt:{$gt:new Date()}}).lean();
  if(!used) invalid();
  return used;
}
export async function resetPassword(body){
  const email=address(body);
  const password=body.password;
  if(typeof password!=="string"||password.length<8||password.length>200) fail("Use 8 to 200 characters.");
  const record=await consume(email,"reset",body.code);
  if(!record.accountId) fail("Invalid or expired code.");
  const salt=randomBytes(16).toString("hex");
  const hash=passwordHash(password,salt);
  await mongoose.connection.transaction(async session=>{
    const changed=await Account.updateOne({_id:record.accountId,email},{$set:{salt,hash}},{session});
    if(!changed.matchedCount) fail("Invalid or expired code.");
    await Session.deleteMany({accountId:record.accountId},{session});
  });
  void accountMail(email,"reset");
  return {ok:true};
}

const SESSION_LIFETIME = 12 * 60 * 60 * 1000;
const sessionSchema = new mongoose.Schema({
  _id: String,
  accountId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
const Session = mongoose.models.CodeGenieSession ||
  mongoose.model("CodeGenieSession", sessionSchema);
const fallbackSessions = new Map();

function tokenId(token) {
  return createHash("sha256").update(token).digest("hex");
}

function publicUser(account) {
  return {
    name: account.name,
    email: account.email,
  };
}

async function createSession(account,event="login") {
  const token = randomBytes(32).toString("base64url");
  if (mongoose.connection.readyState !== 1) {
    fallbackSessions.set(tokenId(token), {
      email: account.email,
      name: account.name,
      expiresAt: Date.now() + SESSION_LIFETIME,
    });
    void accountMail(account.email,event);
    return {token, user: publicUser(account)};
  }
  const accountId = account._id ?? (await Account.findOne({email:account.email}).select("_id").lean())?._id;
  if (!accountId) throw Object.assign(Error("Sign in again."), {status:401});
  await Session.create({
    _id: tokenId(token),
    accountId,
    expiresAt: new Date(Date.now() + SESSION_LIFETIME),
  });
  void accountMail(account.email,event);
  return {token, user: publicUser(account)};
}

function passwordHash(password, salt) {
  return scryptSync(password, salt, 64).toString("hex");
}

function passwordMatches(password, account) {
  if (typeof account.salt !== "string" || typeof account.hash !== "string") {
    return false;
  }
  try {
    const actual = Buffer.from(account.hash, "hex");
    if (actual.length !== 64) return false;
    const expected = scryptSync(password, account.salt, 64);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function bearerToken(req) {
  const authorization = req.headers.authorization || "";
  const match = /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorization.trim());
  return match ? match[1] : "";
}

export async function auth(body, register) {
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw Object.assign(new Error("Enter a valid email address."), {
      status: 400,
    });
  }
  if (password.length < 8 || password.length > 200) {
    throw Object.assign(new Error("Password must be 8-200 characters."), {
      status: 400,
    });
  }

  if (register) {
    if (!name || name.length > 100) {
      throw Object.assign(new Error("Enter your name."), { status: 400 });
    }
    await consume(email,"signup",body.code);
    const salt = randomBytes(16).toString("hex");
    const account = {
      email,
      name,
      salt,
      hash: passwordHash(password, salt),
    };
    await addAccount(account);
    return createSession(account,"welcome");
  }

  const account = await Account.findOne({ email }).lean();
  if (!account || !passwordMatches(password, account)) {
    throw Object.assign(new Error("Invalid email or password."), {
      status: 401,
    });
  }
  return createSession(account);
}

export async function getSession(req) {
  const token = bearerToken(req);
  if (token.length !== 43) return null;
  if (mongoose.connection.readyState !== 1) {
    const session = fallbackSessions.get(tokenId(token));
    if (!session || session.expiresAt <= Date.now()) {
      if (session) fallbackSessions.delete(tokenId(token));
      return null;
    }
    return {name: session.name, email: session.email};
  }
  const session = await Session.findOne({
    _id: tokenId(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session) return null;
  const account = await Account.findById(session.accountId).select("email name").lean();
  return account ? publicUser(account) : null;
}

export async function logout(req) {
  const token = bearerToken(req);
  if (token.length !== 43) return;
  if (mongoose.connection.readyState !== 1) {
    fallbackSessions.delete(tokenId(token));
    return;
  }
  await Session.deleteOne({ _id: tokenId(token) });
}

export async function authGoogle(identity) {
  if (
    !identity ||
    typeof identity.sub !== "string" ||
    typeof identity.email !== "string"
  ) {
    throw Object.assign(new Error("Google identity could not be verified."), {
      status: 401,
    });
  }
  const account = await linkGoogleAccount(identity);
  return createSession(account,"google");
}

export async function updateName(req,body){
 const user=await getSession(req)
 if(!user)throw Object.assign(Error("Sign in first."),{status:401})
 const name=typeof body.name==="string"?body.name.trim():""
 if(!name||name.length>100)throw Object.assign(Error("Enter a name of 1–100 characters."),{status:400})
 const {changeName}=await import("../models/accounts.js")
 await changeName(user.email,name)
 return {name}
}
