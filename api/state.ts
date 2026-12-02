// Vercel function for the ticks people make by hand: daily squats + push-ups, and Hyrox plan items
// done (or not done) without a matching device session. Shared by both of us, so it lives in the repo:
// state.json on the `state` branch (Vercel ignores that branch, see vercel.json), written via the GitHub API.
// GET  → the whole state.  POST { person, type, key, value } → apply one change:
//   daily: key = day, value true | false | null.  plan: key = item id, value true | false | null.
//   move:  key = item id, value = new date "YYYY-MM-DD" | null (back to the plan's date).
// Env: GH_TOKEN (fine-grained, this repo only: Actions read/write + Contents read/write), GH_REPO = "Cacox24/crossover".
type Person = "can" | "efe";
export interface TickState { daily: Record<Person, Record<string, boolean>>; plan: Record<Person, Record<string, boolean>>; moves: Record<Person, Record<string, string>> }
export type TickType = "daily" | "plan" | "move";

const BRANCH = process.env.STATE_BRANCH || "state";
const PATH = "state.json";
const empty = (): TickState => ({ daily: { can: {}, efe: {} }, plan: { can: {}, efe: {} }, moves: { can: {}, efe: {} } });

async function gh(path: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${process.env.GH_REPO}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers ?? {}) },
  });
}

async function read(): Promise<{ state: TickState; sha?: string } | null> {
  const r = await gh(`/contents/${PATH}?ref=${BRANCH}`);
  if (r.status === 404) return { state: empty() };
  if (!r.ok) return null;
  const j = await r.json();
  const state = { ...empty(), ...JSON.parse(Buffer.from(j.content, "base64").toString("utf8")) } as TickState;
  for (const k of ["daily", "plan", "moves"] as const) (state as any)[k] = { ...empty()[k], ...state[k] };
  return { state, sha: j.sha };
}

/** Creates the state branch from main the first time. */
async function ensureBranch() {
  if ((await gh(`/git/ref/heads/${BRANCH}`)).ok) return true;
  const main = await gh(`/git/ref/heads/main`);
  if (!main.ok) return false;
  const sha = (await main.json()).object.sha;
  const r = await gh(`/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha }) });
  return r.ok || r.status === 422;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const valid = (b: any) =>
  b && (b.person === "can" || b.person === "efe") && (b.type === "daily" || b.type === "plan" || b.type === "move") &&
  typeof b.key === "string" && /^[\w:-]{1,40}$/.test(b.key) &&
  (b.value === null || (b.type === "move" ? typeof b.value === "string" && DATE.test(b.value) : typeof b.value === "boolean"));

export default async function handler(req: { method?: string; body?: any }, res: { status: (n: number) => { json: (b: unknown) => void } }) {
  if (!process.env.GH_TOKEN || !process.env.GH_REPO) return res.status(503).json({ error: "not_configured" });
  if (req.method === "GET") {
    const s = await read();
    return s ? res.status(200).json(s.state) : res.status(502).json({ error: "read_failed" });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  const b = typeof req.body === "string" ? JSON.parse(req.body || "null") : req.body;
  if (!valid(b)) return res.status(400).json({ error: "bad_request" });
  if (!(await ensureBranch())) return res.status(502).json({ error: "branch_failed" });

  // Read → apply → write with the file's sha; if someone else wrote in between, read again and retry.
  for (let attempt = 0; attempt < 4; attempt++) {
    const s = await read();
    if (!s) return res.status(502).json({ error: "read_failed" });
    const bucket = (s.state[b.type === "move" ? "moves" : (b.type as "daily" | "plan")] as Record<Person, Record<string, unknown>>)[b.person as Person];
    if (b.value === null) delete bucket[b.key]; else bucket[b.key] = b.value;
    const w = await gh(`/contents/${PATH}`, {
      method: "PUT",
      body: JSON.stringify({
        message: `Tick ${b.person} ${b.type} ${b.key}`, branch: BRANCH, sha: s.sha,
        content: Buffer.from(JSON.stringify(s.state, null, 1)).toString("base64"),
      }),
    });
    if (w.ok) return res.status(200).json(s.state);
    if (w.status !== 409 && w.status !== 422) return res.status(502).json({ error: "write_failed", status: w.status });
  }
  return res.status(409).json({ error: "busy" });
}
