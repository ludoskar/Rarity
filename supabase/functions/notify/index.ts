// Rarity "notify" function: sends phone notifications.
// - type "comment": someone commented (sent by the database when a comment is saved)
// - type "tick": every hour (sent by the database clock): new round + challenge, 24 h, 12 h and 2 h reminders, likes so far
// - type "clike": someone liked your comment (sent by the database when a comment like is saved)
// - type "test": one test notification to one player (uid)
// - every hour: "2 friends posted" each time FRIEND_STEP more of the people you follow have posted this round (2 for now, 3 later when there are more players)
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.39.3";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
webpush.setVapidDetails("mailto:rarity@example.com", Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);

const FRIEND_STEP = 2;
const WINDOW = 36 * 3600e3, EPOCH = Date.UTC(2026, 11, 14, 19, 0);
// same list as DEFIS in index.html: keep both in sync
const DEFIS = ['The most absurd thing on your street','The best building design in your city','The best drink you have today','A weird phenomenon caught on camera','Something that looks like a face but isn’t','The most cursed food combo you can find','An animal with main character energy','A sign that makes zero sense','Something tiny that looks huge','A shadow doing something it shouldn’t','Your city as a movie poster','The loneliest object in town','A door to another world','Perfect symmetry in the wild','Two things that match by accident','The most dramatic sky','Something upside down','A floor worth framing','Nature beating concrete','A reflection that tells a story','The ugliest beautiful building','Your dinner, Michelin-star style','The best vending machine','A colour that hurts your eyes','A staircase to nowhere','Something older than your grandparents','The most chaotic place you go today','A pattern you can’t unsee','Something floating','An everyday object made epic','Light doing something magic','A secret spot nobody knows','A texture you want to touch','A place that looks like another planet','The most confused pigeon','A machine with a personality','Steam, smoke or fog','The best window in town','Something glowing at night','Proof that the season changed'];
const handle = (n: string) => (n || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9_]/g, "") || "user";

async function profiles() {
  const { data } = await sb.from("docs").select("id,data").eq("col", "profiles");
  const m: Record<string, any> = {};
  (data || []).forEach((r: any) => (m[r.id] = r.data));
  return m;
}
async function allSubs() {
  const { data, error } = await sb.from("docs").select("col,data").eq("id", "push");
  if (error) console.error("push rows", error.message);
  return (data || []).filter((r: any) => typeof r.col === "string" && r.col.startsWith("data/users/") && r.data && r.data.sub)
    .map((r: any) => ({ uid: r.col.slice(11), col: r.col, sub: r.data.sub }));
}
async function subs(uids?: string[]) {
  const all = await allSubs();
  return uids ? all.filter((x: any) => uids.includes(x.uid)) : all;
}
let lastErrors: string[] = [];
async function send(list: any[], payload: Record<string, string>) {
  let ok = 0;
  await Promise.all(list.map(async (x) => {
    try { await webpush.sendNotification(x.sub, JSON.stringify(payload), { TTL: 3600 }); ok++; }
    catch (e: any) {
      lastErrors.push(String((e && (e.statusCode || e.message)) || e));
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await sb.from("docs").delete().eq("col", x.col).eq("id", "push");
    }
  }));
  return ok;
}

Deno.serve(async (req) => {
  if (req.headers.get("x-rarity-secret") !== Deno.env.get("NOTIFY_SECRET")) return new Response("no", { status: 401 });
  const body = await req.json().catch(() => ({}));
  lastErrors = [];

  if (body.type === "test") {
    const n = await send(await subs([String(body.uid || "")]), { title: "Rarity test", body: "Notifications work on this phone.", tag: "test" });
    return new Response(`sent ${n} | errors: ${lastErrors.join(",") || "none"}`);
  }

  if (body.type === "clike") {
    const l = body.record && body.record.data;
    if (!l || !l.comment || !l.uid) return new Response("skip");
    const { data: cs } = await sb.from("docs").select("data").eq("col", "comments").eq("id", l.comment).limit(1);
    const c = cs && cs[0] && cs[0].data;
    if (!c || !c.uid || c.uid === l.uid) return new Response("skip");
    // one notification per person and comment, even if they unlike and like again
    const col = "data/users/" + c.uid, key = "cl_" + String(l.comment).slice(0, 80) + "_" + String(l.uid).slice(0, 40);
    const { data: seenRow } = await sb.from("docs").select("id").eq("col", col).eq("id", key).limit(1);
    if (seenRow && seenRow.length) return new Response("already sent");
    const prof = await profiles();
    const who = (prof[l.uid] && prof[l.uid].name) || "Someone";
    const n = await send(await subs([c.uid]), { title: `${who} liked your comment`, body: String(c.text || "").slice(0, 100), tag: "cl" + l.comment });
    await sb.from("docs").upsert({ col, id: key, owner: c.uid, data: { ts: Date.now() }, updated_at: new Date().toISOString() });
    return new Response(`sent ${n} | errors: ${lastErrors.join(",") || "none"}`);
  }

  if (body.type === "comment") {
    const c = body.record && body.record.data;
    if (!c || !c.post) return new Response("skip");
    const { data: posts } = await sb.from("docs").select("data").eq("col", "posts").eq("id", c.post).limit(1);
    const post = posts && posts[0] && posts[0].data;
    const prof = await profiles();
    const who = (prof[c.uid] && prof[c.uid].name) || "Someone";
    const text = String(c.text || "").slice(0, 100);
    const mentioned = new Set<string>();
    const tags = (String(c.text || "").match(/@([A-Za-z0-9_]{2,24})/g) || []).map((t: string) => t.slice(1).toLowerCase());
    Object.keys(prof).forEach((u) => { if (tags.includes(handle(prof[u].name)) && u !== c.uid) mentioned.add(u); });
    let n = 0;
    if (mentioned.size) n += await send(await subs([...mentioned]), { title: `${who} mentioned you`, body: text, tag: "c" + c.post });
    if (post && post.uid && post.uid !== c.uid && !mentioned.has(post.uid))
      n += await send(await subs([post.uid]), { title: `${who} commented on your photo`, body: text, tag: "c" + c.post });
    return new Response(`sent ${n} | errors: ${lastErrors.join(",") || "none"}`);
  }

  if (body.type === "tick") {
    const now = Date.now(), r = Math.floor((now - EPOCH) / WINDOW), start = EPOCH + r * WINDOW;
    const since = Math.round((now - start) / 3600e3), left = Math.round((start + WINDOW - now) / 3600e3);
    const defi = DEFIS[((r % DEFIS.length) + DEFIS.length) % DEFIS.length];
    const all = await subs();
    if (since === 0) return new Response("sent " + await send(all, { title: `Round ${r + 1} is on`, body: `Your rarity is revealed. New challenge: ${defi}`, tag: "round" }));
    let n = 0;
    const { data: rp } = await sb.from("docs").select("id,data").eq("col", "posts").filter("data->>ts", "gte", String(start));
    const roundPosts = (rp || []).filter((p: any) => p.data && p.data.uid);
    if (left === 24 || left === 12 || left === 2) {
      const posted = new Set(roundPosts.map((p: any) => p.data.uid));
      const todo = all.filter((x: any) => !posted.has(x.uid));
      const msg = left === 24 ? { title: "24 hours left", body: `Plenty of time, but don’t forget your shot. Challenge: ${defi}` } : left === 12 ? { title: "12 hours left", body: `Your shot is still waiting. Challenge: ${defi}` } : { title: "Last 2 hours", body: `Take your shot before the round closes. Challenge: ${defi}` };
      n += await send(todo, { ...msg, tag: "round" });
    }
    {
      // friends posted: each time FRIEND_STEP more of the people you follow have posted this round
      const posted = new Set(roundPosts.map((p: any) => p.data.uid));
      const firstTs: Record<string, number> = {};
      roundPosts.forEach((p: any) => { const t = Number(p.data.ts) || 0; if (!firstTs[p.data.uid] || t < firstTs[p.data.uid]) firstTs[p.data.uid] = t; });
      const { data: fl } = await sb.from("docs").select("data").eq("col", "follows");
      const follows: Record<string, Set<string>> = {};
      (fl || []).forEach((f: any) => { const d = f.data || {}; if (d.from && d.to) (follows[d.from] = follows[d.from] || new Set()).add(d.to); });
      const prof = await profiles();
      for (const x of all) {
        const fr = [...(follows[x.uid] || [])].filter((u) => posted.has(u)).sort((a, b) => (firstTs[a] || 0) - (firstTs[b] || 0));
        if (fr.length < FRIEND_STEP) continue;
        const col = "data/users/" + x.uid;
        const { data: st } = await sb.from("docs").select("data").eq("col", col).eq("id", "fpush").limit(1);
        const prev = st && st[0] && st[0].data && st[0].data.round === r ? st[0].data.n || 0 : 0;
        const step = Math.floor(fr.length / FRIEND_STEP) * FRIEND_STEP;
        if (step <= prev) continue;
        const names = fr.slice(prev, step).map((u) => (prof[u] && prof[u].name) || "A friend");
        const who = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0];
        const body = posted.has(x.uid) ? `${who} just posted. Go see their shots.` : `${who} just posted. Post yours to see them. Challenge: ${defi}`;
        const sent = await send([x], { title: `${fr.length} friends posted this round`, body, tag: "friends" });
        n += sent;
        await sb.from("docs").upsert({ col, id: "fpush", owner: x.uid, data: { round: r, n: step }, updated_at: new Date().toISOString() });
      }
    }
    if (since === 12 || since === 24) {
      // likes so far on each person's shot this round: only the number, the details stay secret until the reveal
      const owner: Record<string, string> = {};
      roundPosts.forEach((p: any) => (owner[p.id] = p.data.uid));
      const { data: lk } = await sb.from("docs").select("data").eq("col", "likes").filter("data->>ts", "gte", String(start));
      const count: Record<string, number> = {};
      (lk || []).forEach((l: any) => { const d = l.data || {}; const u = owner[d.post]; if (u && u !== d.uid) count[u] = (count[u] || 0) + (d.super ? 5 : 1); });
      for (const x of all) {
        const c = count[x.uid] || 0;
        if (c > 0) n += await send([x], { title: `${c} like${c > 1 ? "s" : ""} so far`, body: "Your shot is getting noticed. Its rarity is revealed when the round ends.", tag: "likes" });
      }
    }
    return new Response(n ? "sent " + n : `nothing to send (round ${r + 1}, ${since} h in, ${left} h left)`);
  }
  return new Response("unknown", { status: 400 });
});
