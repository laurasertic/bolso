// Avisos no celular (Web Push) a cada gasto novo
// Ações: public (chave pública) | test (aviso de teste) | tx (gasto novo, chamado pelo banco de dados)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const APP_URL = "https://laurasertic.github.io/bolso/";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const eur = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "EUR" });
const NOT_SPENDING = ["Entradas", "Transferências"];

async function secret(name: string): Promise<string | null> {
  const { data } = await db.rpc("get_secret", { p_name: name });
  return data ?? null;
}
async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  const s = await secret("vapid_keys");
  if (s) return JSON.parse(s);
  const k = webpush.generateVAPIDKeys();
  await db.rpc("set_secret", { p_name: "vapid_keys", p_value: JSON.stringify(k) });
  return k;
}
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

async function sendToUser(userId: string, payload: Record<string, unknown>) {
  const k = await vapid();
  webpush.setVapidDetails(APP_URL, k.publicKey, k.privateKey);
  const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", userId);
  let sent = 0; const errors: string[] = [];
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      errors.push(`${e?.statusCode ?? ""} ${e?.body ?? e?.message ?? e}`.trim().slice(0, 200));
    }
  }
  return { sent, total: subs?.length || 0, errors };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const who = await caller(req);
    if (!who) return json({ erro: "não autorizada" }, 401);
    const body = await req.json().catch(() => ({}));

    if (body.action === "public") return json({ key: (await vapid()).publicKey });

    if (body.action === "test" && who.userId) {
      const r = await sendToUser(who.userId, { title: "Bolso 👛", body: "Avisos ligados! Cada gasto novo vai aparecer aqui.", url: APP_URL });
      return json(r);
    }

    if (body.action === "tx" && who.cron) {
      const { data: t } = await db.from("transactions").select("*").eq("id", body.id).maybeSingle();
      if (!t || t.amount >= 0) return json({ ok: true, skip: true });
      const { data: cat } = await db.from("categories").select("emoji").eq("user_id", t.user_id).eq("name", t.category).maybeSingle();
      const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
      const { data: month } = await db.from("transactions").select("amount, category").eq("user_id", t.user_id).lt("amount", 0).gte("booked_at", start.toISOString());
      const spend = (month || []).filter((x: any) => !NOT_SPENDING.includes(x.category));
      const total = -spend.reduce((a: number, x: any) => a + +x.amount, 0);
      const catTotal = -spend.filter((x: any) => x.category === t.category).reduce((a: number, x: any) => a + +x.amount, 0);
      const { data: bud } = await db.from("budgets").select("monthly_limit").eq("user_id", t.user_id).eq("category", t.category).maybeSingle();

      let line = `${cat?.emoji || "🏷️"} ${t.category}`;
      if (bud) {
        const left = +bud.monthly_limit - catTotal;
        line += left >= 0 ? ` · faltam ${eur.format(left)} do limite` : ` · ⚠︎ passou ${eur.format(-left)} do limite`;
      }
      line += `\nEste mês: ${eur.format(total)}`;
      const r = await sendToUser(t.user_id, {
        title: `−${eur.format(Math.abs(+t.amount))} · ${(t.merchant || "Gasto").slice(0, 40)}`,
        body: line, url: APP_URL, tag: t.id,
      });
      return json(r);
    }

    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ erro: (e as Error).message }, 500);
  }
});
