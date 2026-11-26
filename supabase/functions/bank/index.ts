// Conexão com a Sparkasse via Enable Banking (PSD2, só leitura)
// Ações: banks | start | finish | sync
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const APP_URL = "https://laurasertic.github.io/bolso/";
const EB = "https://api.enablebanking.com";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const enc = (s: string) => new TextEncoder().encode(s);

async function secret(name: string): Promise<string | null> {
  const { data } = await db.rpc("get_secret", { p_name: name });
  return data ?? null;
}

/* ---------- JWT RS256 assinado com a chave do Enable Banking ---------- */
function derLen(n: number): number[] {
  if (n < 128) return [n];
  const a: number[] = [];
  while (n > 0) { a.unshift(n & 255); n >>= 8; }
  return [0x80 | a.length, ...a];
}
function pemToPkcs8(pem: string): Uint8Array {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (!pem.includes("BEGIN RSA PRIVATE KEY")) return der;
  // PKCS#1 -> PKCS#8
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const body = [0x02, 0x01, 0x00, ...algo, 0x04, ...derLen(der.length), ...der];
  return new Uint8Array([0x30, ...derLen(body.length), ...body]);
}
const b64url = (u: Uint8Array) => {
  let s = ""; for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function jwt(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const appId = await secret("eb_app_id"), pem = await secret("eb_private_key");
  if (!appId || !pem) throw new Error("Falta configurar o ID e a chave do Enable Banking no app.");
  const key = await crypto.subtle.importKey("pkcs8", pemToPkcs8(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const h = b64url(enc(JSON.stringify({ typ: "JWT", alg: "RS256", kid: appId })));
  const p = b64url(enc(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 })));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc(h + "." + p)));
  return `${h}.${p}.${b64url(sig)}`;
}
async function eb(path: string, init: RequestInit = {}) {
  const r = await fetch(EB + path, { ...init, headers: { Authorization: "Bearer " + await jwt(), "Content-Type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  let j: any; try { j = JSON.parse(t); } catch { j = { raw: t }; }
  if (!r.ok) throw new Error(`Enable Banking ${r.status}: ${j.message || j.error || j.detail || t.slice(0, 200)}`);
  return j;
}

/* ---------- Quem está chamando ---------- */
async function caller(req: Request): Promise<{ cron?: true; userId?: string } | null> {
  const cron = req.headers.get("x-cron-secret");
  if (cron && cron === await secret("cron_secret")) return { cron: true };
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (token) {
    const { data } = await db.auth.getUser(token);
    if (data?.user) return { userId: data.user.id };
  }
  return null;
}

async function sha(s: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", enc(s)));
  return [...b].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

/* ---------- Sincronizar uma conexão ---------- */
async function syncConnection(c: any, full = false) {
  const from = (!c.last_sync || full) ? daysAgo(90) : daysAgo(10); // relê 10 dias: lançamentos chegam atrasados
  let added = 0, merged = 0, balance: number | null = null;
  try {
    for (const a of c.accounts as any[]) {
      const all: any[] = [];
      let key: string | null = null, pages = 0;
      do {
        const q = new URLSearchParams({ date_from: from });
        if (key) q.set("continuation_key", key);
        const r = await eb(`/accounts/${a.uid}/transactions?${q}`);
        all.push(...(r.transactions || []));
        key = r.continuation_key || null;
      } while (key && ++pages < 50);

      const seen: Record<string, number> = {};
      const rows: any[] = [];
      for (const t of all) {
        if (t.status && t.status !== "BOOK") continue; // só lançamentos confirmados (pendentes mudam de ID)
        const v = parseFloat(t.transaction_amount?.amount);
        if (!v) continue;
        const out = t.credit_debit_indicator === "DBIT";
        const amount = out ? -Math.abs(v) : Math.abs(v);
        const rem = (t.remittance_information || []).join(" ").replace(/\s+/g, " ").trim();
        const counter = (out ? t.creditor?.name : t.debtor?.name) || "";
        const date = t.booking_date || t.value_date || t.transaction_date || new Date().toISOString().slice(0, 10);
        let ext = "eb:" + (t.entry_reference || t.transaction_id || await sha(`${date}|${amount}|${counter}|${rem}`));
        if (seen[ext]) { seen[ext]++; ext += "#" + seen[ext]; } else seen[ext] = 1;
        const kind = t.bank_transaction_code?.description || "";
        rows.push({
          user_id: c.user_id, external_id: ext, booked_at: new Date(date + "T12:00:00Z").toISOString(),
          amount, currency: t.transaction_amount?.currency || "EUR",
          merchant: (counter || rem || kind || "Sparkasse").slice(0, 200),
          description: [kind, rem].filter(Boolean).join(" · ").slice(0, 500),
          source: "bank", account: a.iban || a.name || null,
        });
      }

      // o que já existe
      const existing = new Set<string>();
      for (let i = 0; i < rows.length; i += 200) {
        const { data } = await db.from("transactions").select("external_id").eq("user_id", c.user_id).in("external_id", rows.slice(i, i + 200).map((r) => r.external_id));
        (data || []).forEach((d: any) => existing.add(d.external_id));
      }
      // Apple Pay já registrado (mesmo valor, até 4 dias) -> junta em vez de duplicar
      const since = new Date(new Date(from).getTime() - 5 * 864e5).toISOString();
      const { data: apple } = await db.from("transactions").select("id, amount, booked_at")
        .eq("user_id", c.user_id).eq("source", "apple_pay").is("external_id", null).gte("booked_at", since);
      const pool = [...(apple || [])];

      const toInsert: any[] = [];
      for (const r of rows) {
        if (existing.has(r.external_id)) continue;
        const ix = r.amount < 0 ? pool.findIndex((p: any) => Math.abs(+p.amount - r.amount) < 0.005 && Math.abs(new Date(p.booked_at).getTime() - new Date(r.booked_at).getTime()) <= 4 * 864e5) : -1;
        if (ix >= 0) {
          const p = pool.splice(ix, 1)[0];
          const { error } = await db.from("transactions").update({ external_id: r.external_id, account: r.account }).eq("id", p.id);
          if (!error) merged++;
        } else toInsert.push(r);
      }
      for (let i = 0; i < toInsert.length; i += 500) {
        const { data, error } = await db.from("transactions").upsert(toInsert.slice(i, i + 500), { onConflict: "user_id,external_id", ignoreDuplicates: true }).select("id");
        if (error) throw new Error(error.message);
        added += data?.length || 0;
      }

      // saldo
      try {
        const b = await eb(`/accounts/${a.uid}/balances`);
        const order = ["ITAV", "CLAV", "XPCD", "ITBD", "CLBD", "OPBD"];
        const list = b.balances || [];
        const pick = order.map((t) => list.find((x: any) => x.balance_type === t)).find(Boolean) || list[0];
        if (pick) balance = (balance ?? 0) + parseFloat(pick.balance_amount.amount);
      } catch (_) { /* saldo é opcional */ }
    }
    await db.from("bank_connections").update({
      last_sync: new Date().toISOString(), last_error: null,
      ...(balance !== null ? { balance, balance_at: new Date().toISOString() } : {}),
    }).eq("id", c.id);
    return { added, merged };
  } catch (e) {
    await db.from("bank_connections").update({ last_error: String((e as Error).message).slice(0, 500) }).eq("id", c.id);
    throw e;
  }
}

/* ---------- Rotas ---------- */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const who = await caller(req);
    if (!who) return json({ erro: "não autorizada" }, 401);
    const body = await req.json().catch(() => ({}));
    const action = body.action;

    if (action === "sync") {
      let q = db.from("bank_connections").select("*");
      if (who.userId) q = q.eq("user_id", who.userId);
      const { data: conns } = await q;
      const results: any[] = [];
      for (const c of conns || []) {
        if (c.valid_until && new Date(c.valid_until) < new Date()) { results.push({ banco: c.aspsp_name, erro: "autorização vencida" }); continue; }
        try { results.push({ banco: c.aspsp_name, ...(await syncConnection(c)) }); }
        catch (e) { results.push({ banco: c.aspsp_name, erro: (e as Error).message }); }
      }
      return json({ ok: true, results });
    }

    if (!who.userId) return json({ erro: "só a dona" }, 403);

    if (action === "banks") {
      const r = await eb("/aspsps?country=DE");
      const list = (r.aspsps || [])
        .filter((a: any) => /sparkasse/i.test(a.name))
        .map((a: any) => ({ name: a.name, max: a.maximum_consent_validity }));
      return json({ banks: list });
    }

    if (action === "start") {
      const r = await eb("/aspsps?country=DE");
      const bank = (r.aspsps || []).find((a: any) => a.name === body.aspsp);
      if (!bank) return json({ erro: "banco não encontrado" }, 400);
      const secs = Math.min(bank.maximum_consent_validity || 7776000, 180 * 86400);
      const validUntil = new Date(Date.now() + (secs - 3600) * 1000).toISOString();
      const state = crypto.randomUUID();
      await db.from("auth_states").insert({ state, user_id: who.userId, aspsp_name: bank.name });
      const a = await eb("/auth", {
        method: "POST",
        body: JSON.stringify({ access: { valid_until: validUntil }, aspsp: { name: bank.name, country: "DE" }, state, redirect_url: APP_URL, psu_type: "personal" }),
      });
      return json({ url: a.url });
    }

    if (action === "finish") {
      const { data: st } = await db.from("auth_states").select("*").eq("state", body.state).eq("user_id", who.userId).maybeSingle();
      if (!st) return json({ erro: "pedido de conexão não encontrado — tente conectar de novo" }, 400);
      await db.from("auth_states").delete().eq("state", body.state);
      const s = await eb("/sessions", { method: "POST", body: JSON.stringify({ code: body.code }) });
      const accounts = (s.accounts || []).map((a: any) => ({ uid: a.uid, iban: a.account_id?.iban || null, name: a.name || a.product || null, currency: a.currency || "EUR" }));
      const { data: conn, error } = await db.from("bank_connections").insert({
        user_id: who.userId, session_id: s.session_id, aspsp_name: st.aspsp_name, accounts, valid_until: s.access?.valid_until || null,
      }).select("*").single();
      if (error) return json({ erro: error.message }, 500);
      // conexões antigas do mesmo banco saem (a nova substitui)
      await db.from("bank_connections").delete().eq("user_id", who.userId).eq("aspsp_name", st.aspsp_name).neq("id", conn.id);
      const r = await syncConnection(conn, true);
      return json({ ok: true, contas: accounts.length, ...r });
    }

    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ erro: (e as Error).message }, 500);
  }
});
