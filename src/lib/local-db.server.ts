// Self-hosted data layer: one SQLite file plus a folder of files under DATA_DIR.
// It answers the same query calls the rest of the server code makes against the hosted
// database, so every feature runs unchanged without any Lovable service.
import { Blob as NodeBlob } from "node:buffer";
import { mkdirSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Row = Record<string, unknown>;
type Param = string | number | null;

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  lawyer_name TEXT NOT NULL DEFAULT '', lawyer_emails TEXT NOT NULL DEFAULT '[]', lawyer_aliases TEXT NOT NULL DEFAULT '[]',
  internal_domains TEXT NOT NULL DEFAULT '[]', sync_cursor TEXT NOT NULL DEFAULT ${NOW},
  last_synced_at TEXT, last_sync_error TEXT, updated_at TEXT NOT NULL DEFAULT ${NOW});
INSERT OR IGNORE INTO app_settings (id) VALUES (1);
CREATE TABLE IF NOT EXISTS lawyers (
  id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', firm TEXT NOT NULL DEFAULT '', emails TEXT NOT NULL DEFAULT '[]',
  phone TEXT NOT NULL DEFAULT '', aliases TEXT NOT NULL DEFAULT '[]', is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW});
CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY, case_no TEXT NOT NULL UNIQUE, subject TEXT NOT NULL DEFAULT '', requester_name TEXT NOT NULL DEFAULT '',
  requester_email TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '其他', summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '待发律师', created_at TEXT NOT NULL DEFAULT ${NOW}, last_activity_at TEXT NOT NULL DEFAULT ${NOW},
  branch TEXT NOT NULL DEFAULT '', department TEXT NOT NULL DEFAULT '', consult_lawyer TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '', consult_lawyer_id TEXT REFERENCES lawyers(id) ON DELETE SET NULL);
CREATE INDEX IF NOT EXISTS cases_last_activity_idx ON cases (last_activity_at DESC);
CREATE TABLE IF NOT EXISTS mails (
  id TEXT PRIMARY KEY, case_id TEXT REFERENCES cases(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('employee_request','lawyer_reply')), source_message_id TEXT NOT NULL UNIQUE,
  conversation_id TEXT, from_name TEXT NOT NULL DEFAULT '', from_email TEXT NOT NULL, received_at TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '', body_text TEXT NOT NULL DEFAULT '', attachments TEXT NOT NULL DEFAULT '[]',
  ai_summary TEXT NOT NULL DEFAULT '', ai_note TEXT NOT NULL DEFAULT '', forward_to TEXT NOT NULL DEFAULT '[]',
  forward_subject TEXT NOT NULL DEFAULT '', forward_body TEXT NOT NULL DEFAULT '',
  forward_status TEXT NOT NULL DEFAULT 'pending' CHECK (forward_status IN ('pending','sending','sent','skipped')),
  forward_error TEXT, forwarded_at TEXT, forwarded_by TEXT, sent_conversation_id TEXT, created_at TEXT NOT NULL DEFAULT ${NOW},
  original_to TEXT NOT NULL DEFAULT '[]', original_cc TEXT NOT NULL DEFAULT '[]', evidence_checked_at TEXT);
CREATE INDEX IF NOT EXISTS mails_case_idx ON mails (case_id);
CREATE INDEX IF NOT EXISTS mails_status_idx ON mails (forward_status, received_at DESC);
CREATE INDEX IF NOT EXISTS mails_received_idx ON mails (received_at DESC);
CREATE INDEX IF NOT EXISTS mails_sent_conv_idx ON mails (sent_conversation_id);
CREATE TABLE IF NOT EXISTS staff_accounts (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE CHECK (username = lower(username)), display_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL, session_version INTEGER NOT NULL DEFAULT 1, must_change_password INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT ${NOW});
CREATE TABLE IF NOT EXISTS sign_in_attempts (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window_start TEXT NOT NULL DEFAULT ${NOW});
CREATE TABLE IF NOT EXISTS case_remark_images (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE, name TEXT NOT NULL, content_type TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0 AND size <= 10485760), storage_path TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW});
CREATE INDEX IF NOT EXISTS case_remark_images_case_id_idx ON case_remark_images (case_id);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mail_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1), account TEXT, refresh_token TEXT NOT NULL, access_token TEXT, expires_at TEXT,
  updated_at TEXT NOT NULL DEFAULT ${NOW});
`;

const TABLES = ["app_settings", "lawyers", "cases", "mails", "staff_accounts", "sign_in_attempts", "case_remark_images"];
const UUID_TABLES = ["lawyers", "cases", "mails", "staff_accounts", "case_remark_images"];
const JSON_COLUMNS: Record<string, string[]> = {
  app_settings: ["lawyer_emails", "lawyer_aliases", "internal_domains"],
  lawyers: ["emails", "aliases"],
  mails: ["attachments", "forward_to", "original_to", "original_cc"],
};
const BOOLEAN_COLUMNS: Record<string, string[]> = {
  lawyers: ["is_default"],
  staff_accounts: ["must_change_password", "enabled"],
};
// Kept in one text format so that text comparison orders them by time.
const TIME_COLUMNS = ["sync_cursor", "last_synced_at", "updated_at", "created_at", "last_activity_at", "received_at", "forwarded_at", "evidence_checked_at", "window_start"];
/** Many-to-one links a select may embed: table -> embedded table -> the column holding its id. */
const RELATIONS: Record<string, Record<string, string>> = {
  mails: { cases: "case_id" },
  cases: { lawyers: "consult_lawyer_id" },
};

function column(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Invalid column: ${name}`);
  return name;
}

function toTime(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? value : time.toISOString();
}

function toParam(name: string, value: unknown): Param {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value;
  if (TIME_COLUMNS.includes(name)) return String(toTime(value));
  return String(value);
}

function encode(table: string, values: Row): Row {
  const out: Row = {};
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) continue;
    out[column(name)] = JSON_COLUMNS[table]?.includes(name) ? JSON.stringify(value ?? []) : toParam(name, value);
  }
  return out;
}

function decode(table: string, row: Row): Row {
  const out: Row = { ...row };
  for (const name of JSON_COLUMNS[table] ?? []) {
    const value = out[name];
    if (typeof value === "string") out[name] = JSON.parse(value) as unknown;
  }
  for (const name of BOOLEAN_COLUMNS[table] ?? []) if (name in out) out[name] = out[name] === 1;
  return out;
}

interface Item {
  name: string;
  alias: string;
  items?: Item[];
}

/** Parses "a, b, alias:table!fk(c, d)" into plain columns and embedded records. */
export function parseColumns(text: string): Item[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) { parts.push(current); current = ""; } else current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean).map((part) => {
    const embed = /^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/s.exec(part);
    if (embed?.[2]) return { name: embed[2], alias: embed[1] ?? embed[2], items: parseColumns(embed[3] ?? "") };
    return { name: part, alias: part };
  });
}

interface Failure {
  message: string;
  code: string;
}

interface Result {
  data: unknown;
  error: Failure | null;
  count: number | null;
}

function failure(error: unknown): Failure {
  const message = error instanceof Error ? error.message : String(error);
  // Same code the hosted database reports for a duplicate, which callers check for.
  return { message, code: /UNIQUE constraint failed/.test(message) ? "23505" : "LOCAL" };
}

class Query implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private columns = "*";
  private wantCount = false;
  private head = false;
  private returning = false;
  private where: string[] = [];
  private params: Param[] = [];
  private orders: string[] = [];
  private limitTo: number | null = null;
  private offset = 0;
  private values: Row | Row[] = {};
  private mode: "many" | "single" | "maybe" = "many";

  constructor(private readonly sql: DatabaseSync, private readonly table: string) {
    if (!TABLES.includes(table)) throw new Error(`Unknown table: ${table}`);
  }

  select(columns = "*", options: { count?: string; head?: boolean } = {}): this {
    this.columns = columns;
    if (this.op === "select") { this.wantCount = options.count === "exact"; this.head = options.head === true; } else this.returning = true;
    return this;
  }
  insert(values: Row | Row[]): this { this.op = "insert"; this.values = values; return this; }
  update(values: Row): this { this.op = "update"; this.values = values; return this; }
  delete(): this { this.op = "delete"; return this; }

  private compare(name: string, operator: string, value: unknown): this {
    this.where.push(`${column(name)} ${operator} ?`);
    this.params.push(toParam(name, value));
    return this;
  }
  eq(name: string, value: unknown): this { return this.compare(name, "=", value); }
  neq(name: string, value: unknown): this { return this.compare(name, "<>", value); }
  gte(name: string, value: unknown): this { return this.compare(name, ">=", value); }
  lt(name: string, value: unknown): this { return this.compare(name, "<", value); }
  like(name: string, value: string): this { return this.compare(name, "LIKE", value); }
  in(name: string, values: unknown[]): this {
    if (values.length === 0) { this.where.push("0"); return this; }
    this.where.push(`${column(name)} IN (${values.map(() => "?").join(", ")})`);
    this.params.push(...values.map((v) => toParam(name, v)));
    return this;
  }
  not(name: string, operator: string, value: unknown): this {
    if (operator !== "is" || value !== null) throw new Error("Unsupported filter");
    this.where.push(`${column(name)} IS NOT NULL`);
    return this;
  }
  /** Only the "col.ilike.pattern,col.ilike.pattern" form the ledger search uses. */
  or(expression: string): this {
    const parts = expression.split(",").map((part) => /^(\w+)\.ilike\.(.*)$/s.exec(part));
    const clauses: string[] = [];
    for (const part of parts) {
      if (!part?.[1]) throw new Error("Unsupported filter");
      clauses.push(`${column(part[1])} LIKE ?`);
      this.params.push(part[2] ?? "");
    }
    this.where.push(`(${clauses.join(" OR ")})`);
    return this;
  }
  order(name: string, options: { ascending?: boolean } = {}): this {
    this.orders.push(`${column(name)} ${options.ascending === false ? "DESC" : "ASC"}`);
    return this;
  }
  limit(count: number): this { this.limitTo = count; return this; }
  range(from: number, to: number): this { this.offset = from; this.limitTo = to - from + 1; return this; }
  single(): Promise<Result> { this.mode = "single"; return this.run(); }
  maybeSingle(): Promise<Result> { this.mode = "maybe"; return this.run(); }
  then<A = Result, B = never>(resolve?: ((value: Result) => A | PromiseLike<A>) | null, reject?: ((reason: unknown) => B | PromiseLike<B>) | null): Promise<A | B> {
    return this.run().then(resolve, reject);
  }

  private whereSql(): string {
    return this.where.length > 0 ? ` WHERE ${this.where.join(" AND ")}` : "";
  }

  private project(table: string, row: Row, items: Item[]): Row {
    const out: Row = {};
    for (const item of items) {
      if (item.items) {
        const key = RELATIONS[table]?.[item.name];
        if (!key) throw new Error(`Unknown relation: ${table}.${item.name}`);
        const id = row[key];
        const related = typeof id === "string" ? this.sql.prepare(`SELECT * FROM ${item.name} WHERE id = ?`).get(id) : undefined;
        out[item.alias] = related ? this.project(item.name, decode(item.name, related as Row), item.items) : null;
      } else if (item.name === "*") Object.assign(out, row);
      else out[item.alias] = row[column(item.name)];
    }
    return out;
  }

  private nextCaseNo(): string {
    const row = this.sql.prepare("SELECT max((SELECT coalesce(max(value), 0) FROM counters WHERE name = 'case_seq'), (SELECT coalesce(max(CAST(substr(case_no, 9) AS INTEGER)), 0) FROM cases)) AS n").get();
    const next = Number(row?.["n"] ?? 0) + 1;
    this.sql.prepare("INSERT INTO counters (name, value) VALUES ('case_seq', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").run(next);
    return `FW-${new Date().getUTCFullYear()}-${String(next).padStart(4, "0")}`;
  }

  private execute(): Row[] {
    const where = this.whereSql();
    if (this.op === "select") {
      let text = `SELECT * FROM ${this.table}${where}`;
      if (this.orders.length > 0) text += ` ORDER BY ${this.orders.join(", ")}`;
      const params = [...this.params];
      if (this.limitTo !== null) { text += " LIMIT ? OFFSET ?"; params.push(this.limitTo, this.offset); }
      return this.sql.prepare(text).all(...params) as Row[];
    }
    if (this.op === "insert") {
      const rows: Row[] = [];
      for (const raw of Array.isArray(this.values) ? this.values : [this.values]) {
        const values = encode(this.table, raw);
        if (UUID_TABLES.includes(this.table) && !values["id"]) values["id"] = crypto.randomUUID();
        if (this.table === "cases" && !values["case_no"]) values["case_no"] = this.nextCaseNo();
        const names = Object.keys(values);
        const text = `INSERT INTO ${this.table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")}) RETURNING *`;
        rows.push(...(this.sql.prepare(text).all(...names.map((n) => values[n] as Param)) as Row[]));
      }
      return rows;
    }
    if (this.op === "update") {
      const values = encode(this.table, this.values as Row);
      const names = Object.keys(values);
      if (names.length === 0) return [];
      const text = `UPDATE ${this.table} SET ${names.map((n) => `${n} = ?`).join(", ")}${where} RETURNING *`;
      return this.sql.prepare(text).all(...names.map((n) => values[n] as Param), ...this.params) as Row[];
    }
    if (!where) throw new Error("Refusing to delete without a filter");
    return this.sql.prepare(`DELETE FROM ${this.table}${where} RETURNING *`).all(...this.params) as Row[];
  }

  private async run(): Promise<Result> {
    try {
      let count: number | null = null;
      if (this.op === "select" && this.wantCount) {
        count = Number(this.sql.prepare(`SELECT count(*) AS n FROM ${this.table}${this.whereSql()}`).get(...this.params)?.["n"] ?? 0);
        if (this.head) return { data: null, error: null, count };
      }
      const raw = this.execute();
      if (this.op !== "select" && !this.returning) return { data: null, error: null, count };
      const items = parseColumns(this.columns);
      const rows = raw.map((row) => this.project(this.table, decode(this.table, row), items));
      if (this.mode === "many") return { data: rows, error: null, count };
      if (rows.length > 1 || (this.mode === "single" && rows.length === 0)) {
        return { data: null, error: { message: "Expected exactly one row", code: "PGRST116" }, count };
      }
      return { data: rows[0] ?? null, error: null, count };
    } catch (error) {
      return { data: null, error: failure(error), count: null };
    }
  }
}

const WINDOWS: Record<string, number> = { "15 minutes": 15 * 60 * 1000, "1 hour": 60 * 60 * 1000 };

/** Counts one sign-in attempt for a key; false once the limit inside the window is passed. */
function takeSignInAttempt(sql: DatabaseSync, args: Row): boolean {
  const key = String(args["_key"]);
  const windowMs = WINDOWS[String(args["_window"])] ?? 15 * 60 * 1000;
  const now = Date.now();
  const row = sql.prepare("SELECT attempts, window_start FROM sign_in_attempts WHERE key = ?").get(key);
  const expired = !row || new Date(String(row["window_start"])).getTime() < now - windowMs;
  const attempts = expired ? 1 : Number(row["attempts"]) + 1;
  const start = expired ? new Date(now).toISOString() : String(row["window_start"]);
  sql.prepare("INSERT INTO sign_in_attempts (key, attempts, window_start) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET attempts = excluded.attempts, window_start = excluded.window_start").run(key, attempts, start);
  return attempts <= Number(args["_limit"]);
}

function filePath(dir: string, bucket: string, path: string): string {
  const safe = /^[\w.-]+$/;
  const parts = [bucket, ...path.split("/")];
  if (parts.some((p) => !safe.test(p) || p === "." || p === "..")) throw new Error("Invalid file path");
  return join(dir, "files", ...parts);
}

function storage(dir: string) {
  return {
    from: (bucket: string) => ({
      upload: async (path: string, body: Blob | Uint8Array, options: { upsert?: boolean } = {}) => {
        try {
          const target = filePath(dir, bucket, path);
          const exists = await stat(target).then(() => true, () => false);
          if (exists && !options.upsert) return { data: null, error: { message: "The file already exists" } };
          await mkdir(dirname(target), { recursive: true });
          await writeFile(target, body instanceof Uint8Array ? body : new Uint8Array(await body.arrayBuffer()));
          return { data: { path }, error: null };
        } catch (error) {
          return { data: null, error: { message: failure(error).message } };
        }
      },
      download: async (path: string) => {
        try {
          return { data: new NodeBlob([new Uint8Array(await readFile(filePath(dir, bucket, path)))]), error: null };
        } catch (error) {
          return { data: null, error: { message: failure(error).message } };
        }
      },
      remove: async (paths: string[]) => {
        try {
          for (const path of paths) await rm(filePath(dir, bucket, path), { force: true });
          return { data: [], error: null };
        } catch (error) {
          return { data: null, error: { message: failure(error).message } };
        }
      },
    }),
  };
}

/** Builds the client over an open database; exported so tests can use an in-memory one. */
export function createLocalClient(sql: DatabaseSync, dir: string): SupabaseClient<Database> {
  sql.exec("PRAGMA foreign_keys = ON;");
  sql.exec(SCHEMA);
  const client = {
    from: (table: string) => new Query(sql, table),
    rpc: async (name: string, args: Row) => {
      if (name !== "take_sign_in_attempt") return { data: null, error: { message: `Unknown function: ${name}`, code: "LOCAL" } };
      try {
        return { data: takeSignInAttempt(sql, args), error: null };
      } catch (error) {
        return { data: null, error: failure(error) };
      }
    },
    storage: storage(dir),
  };
  return client as unknown as SupabaseClient<Database>;
}

// A finished value shared by all requests of the one Node process that owns the file.
let opened: { dir: string; sql: DatabaseSync; client: SupabaseClient<Database> } | undefined;

async function open(dir: string) {
  if (opened?.dir === dir) return opened;
  // Resolved at run time on the company server; the hosted build never reaches this line.
  const moduleName = "node:sqlite";
  const sqlite = (await import(/* @vite-ignore */ moduleName)) as typeof import("node:sqlite");
  mkdirSync(dir, { recursive: true });
  const sql = new sqlite.DatabaseSync(join(dir, "legal-desk.db"));
  sql.exec("PRAGMA journal_mode = WAL;");
  opened = { dir, sql, client: createLocalClient(sql, dir) };
  return opened;
}

export async function localClient(dir: string): Promise<SupabaseClient<Database>> {
  return (await open(dir)).client;
}

/** Direct access for the few local-only tables that the hosted database does not have. */
export async function localSql(dir: string): Promise<DatabaseSync> {
  return (await open(dir)).sql;
}
