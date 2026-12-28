import type { ImageContent, Message } from "@earendil-works/pi-ai";
export type Status =
  "idle" | "running" | "done" | "error" | "aborted" | "interrupted";
export type Thinking = "off" | "low" | "medium" | "high" | "max";
export interface Workspace {
  id: string;
  name: string;
  path: string;
}
export interface ModelConfig {
  id: string;
  endpoint: string;
  source?: "env" | "deepseek" | "local" | "codex";
  key?: string;
  context: number;
  vision?: boolean;
  reasoning?: boolean;
}
export type Backend = "pi" | "opencode";
export interface Options {
  backend?: Backend;
  profile?: import("./catalog.ts").Profile;
  sessionFeedback?: string;
  model: string;
  mode: "plan" | "normal";
  permission: "workspace" | "ask" | "read" | "full";
  thinking: Thinking;
  goal: string;
  preset: string;
  todos: { text: string; done: boolean }[];
}
interface TaskIdentity {
  id: string;
  title: string;
  assignee: string;
}
export interface LegacyBoardItem extends TaskIdentity {
  status: "pending" | "active" | "done";
  dependency: string;
}
export interface BoardItem extends TaskIdentity {
  status: LegacyBoardItem["status"] | "deleted";
  revision: number;
  description: string;
  blockedBy: string[];
  writeScopes: string[];
}
export interface WorkspaceDelta {
  path: string;
  status: "added" | "modified" | "deleted" | "clean";
}
export interface Session extends Options {
  gitChanges?: WorkspaceDelta[];
  board?: (BoardItem | LegacyBoardItem)[];
  team?: boolean;
  goalPaused?: boolean;
  goalRounds?: number;
  feedback?: Record<number, { rating: "good" | "bad"; detail: string }>;
  taskId?: string;
  id: string;
  space: string;
  title: string;
  status: Status;
  updated: number;
  usage: number;
  requestId?: string;
  pin?: boolean;
  archived?: boolean;
  parent?: string;
  agentName?: string;
  error?: string;
  steps?: number;
  summary?: string;
  cut?: number;
  workflow?: { steps: string[]; outputs: StepResult[] };
}
export interface StepResult {
  id: string;
  status: Status;
  result: string;
}
export interface Prompt {
  text: string;
  images?: ImageContent[];
  steer?: boolean;
  requestId?: string;
}
export interface QueuedPrompt {
  /** A display preview, never replayed as model input. */
  text: string;
  steer: boolean;
  requestId?: string;
}
export type JobStatus =
  "running" | "stopping" | "completed" | "killed" | "failed";
export interface JobInfo {
  id: string;
  space: string;
  sid: string;
  kind: "pwsh" | "bash";
  status: JobStatus;
  label: string;
  command: string;
  started: number;
  ended?: number;
  code: number | null;
  signal?: string;
  reason?: string;
  dropped: number;
}
export interface JobUpdate {
  info: Omit<JobInfo, "command">;
  /** Absolute UTF-16 offset. Resume at from + text.length. */
  from: number;
  text: string;
}
export interface Task {
  backend?: Backend;
  id: string;
  name: string;
  space: string;
  model: string;
  prompt: string;
  state: "on" | "paused" | "ended";
  next: number;
  interval?: number;
  at?: number;
  cron?: string;
  rrule?: string;
  target?: "new" | "new_once" | "this_session";
  targetSession?: string;
  profile?: import("./catalog.ts").Profile;
  receipts?: { at: number; session: string; status: Status; error?: string }[];
  zone?: string;
  running?: boolean;
  last?: number;
  session?: string;
  error?: string;
}
export interface Plugin {
  id: string;
  name: string;
  type: "skill" | "preset" | "prompt" | "mcp";
  enabled: boolean;
  command?: string;
  args?: string[];
  content?: string;
}
export interface Edit {
  id: string;
  sid: string;
  path: string;
  before: string | null;
  after: string;
  patch: string;
  time: number;
  undone?: boolean;
}
export interface Settings {
  id: string;
  steps?: number;
  system?: string;
  timeout?: number;
  outputLimit?: number;
  subModel?: string;
  mask?: boolean;
  recommendations?: boolean;
  defaultProfile?: import("./catalog.ts").Profile;
  searchUrl?: string;
  searchCount?: number;
  searchLimit?: number;
  searchEnabled?: boolean;
  fetchEnabled?: boolean;
}
export interface Records {
  models: ModelConfig;
  spaces: Workspace;
  sessions: Session;
  promptRequests: { id: string; recent: string[] };
  tasks: Task;
  plugins: Plugin;
  extensions: import("./extensions.ts").ExtensionSetting;
  changes: Edit;
  settings: Settings;
}
export interface Approval {
  id: string;
  sid: string;
  kind: string;
  detail: string;
}
export interface BackendInfo {
  id: Backend;
  name: string;
  enabled: boolean;
}
export interface State {
  backends: BackendInfo[];
  openCodeEnabled: boolean;
  jobCounts: Record<string, { running: number; total: number }>;
  models: (Omit<ModelConfig, "key"> & { secured: boolean })[];
  spaces: Workspace[];
  sessions: Session[];
  tasks: Task[];
  plugins: Plugin[];
  extensions: import("./extensions.ts").ExtensionInfo[];
  extensionWarnings: string[];
  settings: Partial<Settings>;
  platform: string;
  approvals: Approval[];
}
export interface Live {
  text?: string;
  thinking?: string;
  tool?: string;
}
export interface History {
  session: Session;
  messages: Message[];
  queue: QueuedPrompt[];
  live: Live;
  changes: Omit<Edit, "before" | "after">[];
}
export interface Attachment {
  name: string;
  text?: string;
  image?: ImageContent;
}
export interface FileItem {
  name: string;
  path: string;
  dir: boolean;
}
