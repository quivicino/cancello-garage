// Cancello / Garage — Cloudflare Worker (Shelly Cloud Control API v2)
// Segreti da impostare nel Worker (Settings > Variables and Secrets, tipo "Secret"):
//   SHELLY_HOST   es. shelly-103-eu.shelly.cloud   (senza https:// e senza /)
//   SHELLY_KEY    auth key cloud dall'app Shelly
//   ID_CANCELLO   device id Shelly del cancello (es. a0b1c2d3e4f5)
//   ID_GARAGE     device id Shelly del garage
//   PIN           PIN numerico (consigliati 6+ cifre)
//   PATH_TOKEN    stringa casuale lunga (es. 24 caratteri), diventa parte dell'URL
// Variabile opzionale (testo): PULSE = secondi di impulso (default 1)

const fails = new Map(); // ip -> {n, until}  (per-isolate, freno ai tentativi)

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const base = "/" + env.PATH_TOKEN;
    if (!env.PATH_TOKEN || (url.pathname !== base && url.pathname !== base + "/" && url.pathname !== base + "/api"))
      return new Response("Not found", { status: 404 });

    if (url.pathname === base + "/api") {
      if (req.method !== "POST") return json({ ok: false, err: "Metodo non ammesso" }, 405);
      return api(req, env);
    }
    return new Response(PAGE.replaceAll("__API__", base + "/api"), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-robots-tag": "noindex",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; manifest-src 'self'",
      },
    });
  },
};

async function api(req, env) {
  const ip = req.headers.get("cf-connecting-ip") || "?";
  const f = fails.get(ip);
  if (f && f.until > Date.now()) return json({ ok: false, err: "Troppi tentativi, riprova tra poco" }, 429);

  let body;
  try { body = await req.json(); } catch { return json({ ok: false, err: "Richiesta non valida" }, 400); }

  if (!(await sameStr(String(body.pin ?? ""), String(env.PIN)))) {
    const n = (f?.n || 0) + 1;
    fails.set(ip, { n, until: n >= 5 ? Date.now() + 15 * 60e3 : 0 });
    await new Promise(r => setTimeout(r, 1000));
    return json({ ok: false, err: "PIN errato", pinBad: true }, 401);
  }
  fails.delete(ip);

  if (body.action === "check") return json({ ok: true });

  const id = { cancello: env.ID_CANCELLO, garage: env.ID_GARAGE }[body.target];
  if (!id) return json({ ok: false, err: "Destinazione sconosciuta" }, 400);

  const pulse = Number(env.PULSE || 1);
  const r = await fetch(`https://${env.SHELLY_HOST}/v2/devices/api/set/switch?auth_key=${encodeURIComponent(env.SHELLY_KEY)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, channel: 0, on: true, toggle_after: pulse }),
  });
  if (r.ok) return json({ ok: true });

  let msg = `Errore Shelly Cloud (${r.status})`;
  try {
    const e = await r.json();
    const map = { DEVICE_OFFLINE: "Dispositivo offline", DEVICE_NOT_FOUND: "Device ID non trovato", UNAUTHORIZED: "Auth key non valida" };
    if (e.error) msg = map[e.error] || e.error;
  } catch {}
  if (r.status === 429) msg = "Troppo veloce: aspetta un secondo e riprova";
  return json({ ok: false, err: msg }, 502);
}

async function sameStr(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest("SHA-256", enc.encode(s))));
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(x, y)
    : new Uint8Array(x).every((v, i) => v === new Uint8Array(y)[i]);
}

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const PAGE = `<!DOCTYPE html>
<html lang="it"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Cancello">
<meta name="theme-color" content="#141517">
<title>Cancello e garage</title>
<style>
:root{color-scheme:dark;--bg:#141517;--ink:#f1f2f4;--mut:#9a9ea6;--acc:#ff4f00;--ok:#3ccf7a;--bad:#ff5a5a}
*{box-sizing:border-box;min-width:0;-webkit-tap-highlight-color:transparent}
html,body{height:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
 display:flex;flex-direction:column;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));user-select:none;-webkit-user-select:none}
h1{font-size:22px;margin:4px 4px 14px;font-weight:650}
main{flex:1;display:grid;grid-template-rows:1fr 1fr;gap:14px}
.b{position:relative;overflow:hidden;border:0;border-radius:22px;background:#24262a;color:var(--ink);font-family:inherit;font-size:34px;font-weight:700;line-height:1.1;
 display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;touch-action:none;cursor:pointer}
.b small{font-size:16px;font-weight:500;color:var(--mut)}
.b .f{position:absolute;inset:0;background:var(--acc);transform:scaleX(0);transform-origin:left;z-index:0}
.b span,.b small{position:relative;z-index:1}
.b.hold .f{transform:scaleX(1);transition:transform .7s linear}
.b.sent{background:var(--ok);color:#06210f}.b.sent small{color:#06210f}
.b.err{background:var(--bad)}.b.err small{color:#fff}
.b:focus-visible{outline:3px solid var(--acc);outline-offset:3px}
#lock{position:fixed;inset:0;z-index:10;background:var(--bg);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px}
#lock[hidden]{display:none}
#pin{font-family:inherit;font-size:28px;font-weight:600;letter-spacing:.3em;text-align:center;width:min(280px,100%);padding:14px;border-radius:14px;border:2px solid #3a3d42;background:#1d1f22;color:var(--ink)}
#pin:focus{outline:none;border-color:var(--acc)}
#go{font-family:inherit;font-size:18px;font-weight:700;padding:14px 28px;border:0;border-radius:14px;background:var(--acc);color:#fff;min-width:200px}
label{color:var(--mut);font-size:15px;display:flex;gap:8px;align-items:center}
#msg{min-height:1.4em;color:var(--bad);text-align:center}
footer{display:flex;justify-content:space-between;color:var(--mut);font-size:14px;padding:12px 4px 0}
footer button{background:none;border:0;color:var(--mut);font:inherit;text-decoration:underline;padding:10px 0}
@media (prefers-reduced-motion:reduce){.b.hold .f{transition:none}}
</style></head><body>
<h1>Cancello e garage</h1>
<main>
 <button class="b" data-t="cancello"><i class="f"></i><span>Cancello</span><small>Tieni premuto</small></button>
 <button class="b" data-t="garage"><i class="f"></i><span>Garage</span><small>Tieni premuto</small></button>
</main>
<footer><span id="st"></span><button id="out">Blocca</button></footer>
<div id="lock">
 <h1>Inserisci il PIN</h1>
 <input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12">
 <label><input id="rem" type="checkbox"> Ricorda su questo telefono</label>
 <button id="go">Sblocca</button>
 <div id="msg"></div>
</div>
<script>
{
const API="__API__", HOLD=700;
const $=s=>document.querySelector(s);
let pin=null;
try{pin=localStorage.getItem("gpin")}catch(e){}
const call=async(o)=>{
  const r=await fetch(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin,...o})});
  let j={};try{j=await r.json()}catch(e){j={ok:false,err:"Risposta non valida ("+r.status+")"}}
  return j;
};
const lock=(m)=>{pin=null;try{localStorage.removeItem("gpin")}catch(e){};$("#lock").hidden=false;$("#msg").textContent=m||"";$("#pin").value="";setTimeout(()=>$("#pin").focus(),50)};
const unlock=async()=>{
  pin=$("#pin").value.trim(); if(!pin)return;
  $("#go").disabled=true;$("#msg").textContent="";
  try{
    const j=await call({action:"check"});
    if(j.ok){ if($("#rem").checked){try{localStorage.setItem("gpin",pin)}catch(e){}} $("#lock").hidden=true; }
    else lock(j.err);
  }catch(e){lock("Rete non disponibile")}
  $("#go").disabled=false;
};
$("#go").onclick=unlock;
$("#pin").onkeydown=e=>{if(e.key==="Enter")unlock()};
$("#out").onclick=()=>lock();
if(pin) $("#lock").hidden=true; else lock();

document.querySelectorAll(".b").forEach(b=>{
  let t=null, busy=false;
  const sm=b.querySelector("small");
  const reset=(ms)=>setTimeout(()=>{b.className="b";sm.textContent="Tieni premuto";busy=false},ms);
  const cancel=()=>{clearTimeout(t);t=null;if(!busy)b.classList.remove("hold")};
  const fire=async()=>{
    busy=true;sm.textContent="Invio…";
    if(navigator.vibrate)navigator.vibrate(40);
    try{
      const j=await call({target:b.dataset.t});
      if(j.ok){b.className="b sent";sm.textContent="Comando inviato";$("#st").textContent="Ultimo: "+b.querySelector("span").textContent+" alle "+new Date().toLocaleTimeString("it-IT");reset(1800)}
      else if(j.pinBad){b.className="b";busy=false;lock(j.err)}
      else{b.className="b err";sm.textContent=j.err||"Errore";reset(3000)}
    }catch(e){b.className="b err";sm.textContent="Rete non disponibile";reset(3000)}
  };
  b.addEventListener("pointerdown",e=>{if(busy)return;e.preventDefault();b.setPointerCapture(e.pointerId);b.classList.add("hold");t=setTimeout(()=>{t=null;fire()},HOLD)});
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>b.addEventListener(ev,cancel));
  b.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&!busy&&!e.repeat){e.preventDefault();fire()}});
  b.addEventListener("contextmenu",e=>e.preventDefault());
});
}
</script>
</body></html>`;
