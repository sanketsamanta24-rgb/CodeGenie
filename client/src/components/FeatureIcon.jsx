import {
  Bot,
  Bug,
  ShieldCheck,
  Users,
  UserCheck,
  GitBranch,
  GitPullRequest,
  GitCommitHorizontal,
  MessageSquare,
  TrendingUp,
  FileText,
  Link,
  Rocket
} from "lucide-react";

const icons = {
  ai: Bot,
  bug: Bug,
  shield: ShieldCheck,
  users: Users,
  user: UserCheck,
  git: GitBranch,
  pull: GitPullRequest,
  commit: GitCommitHorizontal,
  comment: MessageSquare,
  chart: TrendingUp,
  doc: FileText,
  link: Link,
  rocket: Rocket
};

export default function FeatureIcon({ name, size = 28 }) {
  const Icon = icons[name] || Bot;

  return (
    <Icon
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
    />
  );
}