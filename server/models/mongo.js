import mongoose from 'mongoose';

const { Schema } = mongoose;

const accountSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  name: { type: String, required: true, maxlength: 100 },
  salt: { type: String, default: '' },
  hash: { type: String, default: '' },
  googleSub: { type: String, sparse: true, unique: true },
}, { timestamps: true, versionKey: false });

const projectSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  ownerEmail: { type: String, required: true, lowercase: true, index: true },
  name: { type: String, required: true, maxlength: 80 },
  revision: { type: Number, default: 0 },
  updated: { type: Number, default: Date.now },
  project: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true, versionKey: false, minimize: false });

const collaborationSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, maxlength: 80 },
  ownerEmail: { type: String, required: true, lowercase: true, index: true },
  joinMode: { type: String, enum: ['both'], default: 'both' },
  removed: {type:[String],default:[]},
  members: { type: [Schema.Types.Mixed], default: [] },
  requests: { type: [Schema.Types.Mixed], default: [] },
  invitations: { type: [Schema.Types.Mixed], default: [] },
  sharedProjects: { type: [Schema.Types.Mixed], default: [] },
  activity: { type: [Schema.Types.Mixed], default: [] },
}, { timestamps: true, optimisticConcurrency: true, minimize: false });

const legacyWorkspaceSchema = new Schema({
  key: { type: String, required: true, unique: true, index: true },
  ownerEmail: { type: String, required: true, lowercase: true, index: true },
  data: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true, versionKey: false, minimize: false });

export const Account = mongoose.models.Account || mongoose.model('Account', accountSchema);
export const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);
export const CollaborationWorkspace = mongoose.models.CollaborationWorkspace || mongoose.model('CollaborationWorkspace', collaborationSchema);
export const LegacyWorkspace = mongoose.models.LegacyWorkspace || mongoose.model('LegacyWorkspace', legacyWorkspaceSchema);

export async function connectDatabase(uri = process.env.MONGODB_URI, options = {}) {
  if (!uri) throw new Error('MONGODB_URI is required. Add your MongoDB Atlas connection string to server/.env.');
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, autoIndex: true, ...options });
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

const branchSchema = new Schema({
  workspaceId: {type:String, required:true}, projectId: {type:String, required:true},
  author: {type:String, required:true}, base:Number, revision:Number,
  state: {type:String, enum:['draft','pending'], default:'draft'},
  title:String, feedback:String, project:Schema.Types.Mixed,
}, {timestamps:true, minimize:false});
branchSchema.index({workspaceId:1, projectId:1, author:1}, {unique:true});
export const Branch = mongoose.models.Branch || mongoose.model('Branch', branchSchema);
