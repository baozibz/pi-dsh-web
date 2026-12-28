import type { Attachment, State } from "../shared/types.ts";

// Keep only text in this tab. The worst case is about 2 MiB of UTF-16
// storage. Larger drafts and attachments remain usable in memory.
const prefix = "pi:draft:";
const maxSaved = 16;
const maxLength = 64 * 1024;
const key = (space: string, id: string) => prefix + JSON.stringify([space, id]);

export interface ChatDraft {
  space: string;
  id: string;
  text: string;
  revision: number;
  files: readonly Attachment[];
  sending: boolean;
  retry?: { id: string; steer: boolean };
}

export class Drafts {
  private entries = new Map<string, ChatDraft>();
  private saved = new Set<string>();
  private storage?: Storage;

  constructor() {
    try {
      this.storage = sessionStorage;
      for (const name of Object.keys(this.storage))
        if (name.startsWith(prefix)) this.saved.add(name);
    } catch {
      this.storage = undefined;
    }
  }

  restore(state: Pick<State, "spaces" | "sessions">) {
    this.prune(state);
    // Old keys lacked a workspace. Do not guess where a blank draft belongs.
    for (const name of Object.keys(this.storage || {})) {
      if (!name.startsWith("draft:")) continue;
      const id = name.slice("draft:".length);
      const space = id
        ? state.sessions.find((session) => session.id === id)?.space
        : state.spaces.length === 1 && state.spaces[0].id;
      if (!space) continue;
      const entry = this.open(space, id);
      if (!entry.text) this.edit(entry, this.storage.getItem(name) || "");
      this.storage.removeItem(name);
    }
    return {
      space: this.storage?.getItem("pi:space") ?? localStorage.space,
      id: this.storage?.getItem("pi:sid") ?? localStorage.sid,
    };
  }

  select(entry: ChatDraft) {
    localStorage.space = entry.space;
    localStorage.sid = entry.id;
    try {
      this.storage?.setItem("pi:space", entry.space);
      this.storage?.setItem("pi:sid", entry.id);
    } catch {
      // Still open the requested conversation when tab storage is full.
    }
  }

  open(space: string, id: string): ChatDraft {
    const name = key(space, id);
    const existing = this.entries.get(name);
    if (existing) return existing;
    const entry: ChatDraft = {
      space,
      id,
      text: this.storage?.getItem(name) || "",
      revision: 0,
      files: [],
      sending: false,
    };
    this.entries.set(name, entry);
    return entry;
  }

  edit(entry: ChatDraft, text: string) {
    if (text === entry.text) return;
    entry.text = text;
    entry.revision++;
    entry.retry = undefined;
    this.save(entry);
  }

  setFiles(entry: ChatDraft, files: Attachment[]) {
    entry.files = files;
    entry.retry = undefined;
  }

  addFile(entry: ChatDraft, file: Attachment) {
    this.setFiles(entry, [...entry.files, file]);
  }

  requestId(entry: ChatDraft, steer: boolean) {
    if (entry.retry?.steer !== steer)
      entry.retry = { id: crypto.randomUUID(), steer };
    return entry.retry.id;
  }

  // Keep object identity across creation so pending reads and responses
  // still belong to this conversation even after the user navigates away.
  bind(entry: ChatDraft, id: string) {
    const previous = key(entry.space, entry.id);
    if (this.entries.get(previous) !== entry) return false;
    // SSE can expose the new session before /new returns. A draft already
    // opened there belongs to the user's later interaction.
    if (this.entries.has(key(entry.space, id))) return true;
    this.entries.delete(previous);
    this.forget(previous);
    entry.id = id;
    this.entries.set(key(entry.space, id), entry);
    this.save(entry);
    return true;
  }

  submitted(entry: ChatDraft, revision: number, sent: Attachment[]) {
    if (entry.revision === revision) this.edit(entry, "");
    this.setFiles(
      entry,
      entry.files.filter((file) => !sent.includes(file)),
    );
  }

  prune(state: Pick<State, "spaces" | "sessions">) {
    const valid = new Set(state.spaces.map((w) => key(w.id, "")));
    for (const session of state.sessions)
      valid.add(key(session.space, session.id));
    for (const name of this.entries.keys())
      if (!valid.has(name)) this.entries.delete(name);
    for (const name of this.saved) if (!valid.has(name)) this.forget(name);
  }

  clear() {
    this.entries.clear();
    for (const name of this.saved) this.forget(name);
    for (const name of Object.keys(this.storage || {}))
      if (name.startsWith("draft:") || name === "pi:space" || name === "pi:sid")
        this.storage.removeItem(name);
  }

  private forget(name: string) {
    this.saved.delete(name);
    this.storage?.removeItem(name);
  }

  private save(entry: ChatDraft) {
    const name = key(entry.space, entry.id);
    if (!this.storage || this.entries.get(name) !== entry) return;
    if (!entry.text || entry.text.length > maxLength) return this.forget(name);
    try {
      this.storage.setItem(name, entry.text);
      this.saved.delete(name);
      this.saved.add(name);
      while (this.saved.size > maxSaved)
        this.forget(this.saved.values().next().value);
    } catch {
      // Quota exhaustion must not break typing or restore an obsolete value.
      this.forget(name);
    }
  }
}
