import { getStore } from "@netlify/blobs";

const H = { "Content-Type": "application/json" };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: H });

const DEFAULT = {
  taskState: {},
  unlockedMonths: [1],
  unlockDates: { "1": Date.now() }
};

export default async (request) => {
  const PIN = process.env.CONSULTANT_PIN || "CONSULT2025";

  let store;
  try {
    store = getStore({ name: "lawry-tracker", consistency: "strong" });
  } catch (e) {
    return json({ error: "Storage unavailable" }, 500);
  }

  async function getState() {
    let s = await store.get("state", { type: "json" });
    if (!s) { s = { ...DEFAULT, unlockDates: { "1": Date.now() } }; await store.setJSON("state", s); }
    return s;
  }

  const url = new URL(request.url);
  const action = url.searchParams.get("action");

  if (request.method === "OPTIONS") return new Response(null, { status: 204 });

  try {
    if (request.method === "GET") {
      const s = await getState();
      if (action === "state") {
        return json({ taskState: s.taskState || {}, unlockedMonths: s.unlockedMonths || [1], unlockDates: s.unlockDates || {} });
      }
      if (action === "dashboard") {
        if (url.searchParams.get("pin") !== PIN) return json({ error: "Invalid PIN" }, 401);
        return json(s);
      }
    }

    if (request.method === "POST") {
      const body = await request.json();
      let s = await getState();

      if (body.action === "toggle") {
        if (!s.taskState[body.taskId]) s.taskState[body.taskId] = {};
        const t = s.taskState[body.taskId];
        t.done = !t.done;
        t.doneAt = t.done ? Date.now() : null;
        await store.setJSON("state", s);
        return json({ success: true, done: t.done });
      }

      if (body.action === "note") {
        if (!s.taskState[body.taskId]) s.taskState[body.taskId] = {};
        s.taskState[body.taskId].notes = body.note || "";
        await store.setJSON("state", s);
        return json({ success: true });
      }

      if (body.action === "unlock") {
        if (body.pin !== PIN) return json({ error: "Invalid PIN" }, 401);
        const m = parseInt(body.month);
        if (!isNaN(m) && m >= 1 && m <= 6 && !s.unlockedMonths.includes(m)) {
          s.unlockedMonths.push(m);
          s.unlockedMonths.sort((a, b) => a - b);
          s.unlockDates = s.unlockDates || {};
          s.unlockDates[String(m)] = Date.now();
        }
        await store.setJSON("state", s);
        return json({ success: true, unlockedMonths: s.unlockedMonths });
      }

      if (body.action === "lock") {
        if (body.pin !== PIN) return json({ error: "Invalid PIN" }, 401);
        const m = parseInt(body.month);
        if (m > 1) {
          s.unlockedMonths = s.unlockedMonths.filter(x => x !== m);
          if (s.unlockDates) delete s.unlockDates[String(m)];
        }
        await store.setJSON("state", s);
        return json({ success: true, unlockedMonths: s.unlockedMonths });
      }
    }
  } catch (e) {
    return json({ error: "Server error", detail: e.message }, 500);
  }

  return json({ error: "Not found" }, 404);
};

export const config = { path: "/.netlify/functions/api" };
