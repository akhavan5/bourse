export const config = { runtime: "edge", regions: ["fra1"] };
// دیده‌بان بورس - ورسل (api/app.js) - منبع داده: BrsApi
const KEY = process.env.BRS_KEY || "BK7LHUpHBCbSVpmp7LkUaxePRU6YZEx7";
const BASE = "https://Api.BrsApi.ir/Tsetmc/";
const SRC = { main: "AllSymbols.php?type=1", bond: "AllSymbols.php?type=4", option: "Option.php?" };
const url = (p) => BASE + p + "&key=" + KEY;
// فاصله‌ی تازه‌سازی (دقیقه) متناسب با سهمیه؛ بازار: شنبه تا چهارشنبه ۹ تا ۱۵ تهران
function ttl(type) {
    const t = new Date(Date.now() + 12600000), d = t.getUTCDay(), h = t.getUTCHours();
    const open = d !== 4 && d !== 5 && h >= 9 && h < 15;
    const min = !open ? 120 : type === "main" ? 5 : type === "option" ? 40 : 60;
    return min * 60000;
}

const norm = (s) => String(s || "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ").trim();
const cache = {};

async function get(link) {
    const r = await fetch(link, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
    const t = await r.text();
    if (!r.ok) throw new Error("BrsApi " + r.status + " " + t.slice(0, 150));
    const d = JSON.parse(t);
    const list = Array.isArray(d) ? d : Object.values(d || {}).find(Array.isArray);
    if (!list) throw new Error("پاسخ BrsApi: " + t.slice(0, 150));
    return list;
}
// فقط فیلدهای لازم برای فهرست؛ بقیه هنگام باز کردن نماد ساخته می‌شوند
function slim(x) {
    return { id: String(x.id), s: norm(x.l18), n: norm(x.l30), sec: norm(x.cs), fund: String(x.cs || "").includes("صندوق"), last: x.pl, prev: x.py, vol: x.tvol, val: x.tval, x };
}
function full(r) {
    const x = r.x;
    return {
        id: r.id, s: r.s, n: r.n, sec: r.sec, bi: x.Buy_I_Volume, si: x.Sell_I_Volume, bc: x.Buy_CountI, sc: x.Sell_CountI, last: r.last, prev: r.prev, vol: r.vol, val: r.val,
        close: x.pc, first: x.pf, lo: x.pmin, hi: x.pmax, min: x.tmin, max: x.tmax, cnt: x.tno, eps: x.eps, pe: x.pe,
        ob: [1, 2, 3, 4, 5].map((i) => [x["zd" + i], x["qd" + i], x["pd" + i], x["po" + i], x["qo" + i], x["zo" + i]]),
    };
}
async function market(type) {
    const c = cache[type];
    if (c && Date.now() - (c.tried || c.at) < ttl(type)) return c;
    try {
        const rows = (await get(url(SRC[type]))).map(slim);
        cache[type] = { at: Date.now(), rows, map: new Map(rows.map((r) => [r.id, r])) };
        return cache[type];
    } catch (e) {
        if (c) { c.tried = Date.now(); return c; }
        throw e;
    }
}
// نماد را به ترتیب در سهام، اختیار و اوراق پیدا می‌کند
async function find(id) {
    let at = Date.now();
    for (const type of ["main", "option", "bond"]) {
        const m = await market(type);
        at = m.at;
        if (m.map.has(id)) return { at, r: m.map.get(id) };
    }
    return { at };
}
const hist = {};
async function history(r) {
    const c = hist[r.id];
    if (c && Date.now() - c.at < 43200000) return c.v;
    const d = await get(url("History.php?type=0&l18=" + encodeURIComponent(r.x.l18)));
    const v = d.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-90).map((x) => x.pc);
    hist[r.id] = { at: Date.now(), v };
    return v;
}

const N = Number;
const FILTERS = {
    qbuy: (x) => N(x.tmax) > 0 && N(x.pd1) === N(x.tmax) && !N(x.qo1),
    qsell: (x) => N(x.tmin) > 0 && N(x.po1) === N(x.tmin) && !N(x.qd1),
    power: (x) => x.Buy_CountI > 0 && x.Sell_CountI > 0 && x.Sell_I_Volume > 0 && (x.Buy_I_Volume / x.Buy_CountI) / (x.Sell_I_Volume / x.Sell_CountI) >= 2,
    money: (x) => N(x.Buy_I_Volume) > N(x.Sell_I_Volume),
    gap: (x) => N(x.plp) - N(x.pcp) > 2,
    rebound: (x) => N(x.tmin) > 0 && N(x.pmin) > 0 && N(x.pmin) <= N(x.tmin) * 1.01 && N(x.plp) > 0,
    value: (x) => N(x.eps) > 0 && N(x.pe) > 0 && N(x.pe) < 6,
};
// سرانه‌ی خرید و فروش حقیقی (حجم)
const perBuy = (x) => N(x.Buy_CountI) > 0 ? N(x.Buy_I_Volume) / N(x.Buy_CountI) : 0;
const perSell = (x) => N(x.Sell_CountI) > 0 ? N(x.Sell_I_Volume) / N(x.Sell_CountI) : 0;
// جمع پنج ردیف دفتر سفارش
const sum5 = (x, k) => [1, 2, 3, 4, 5].reduce((s, i) => s + N(x[k + i] || 0), 0);
Object.assign(FILTERS, {
    spower: (x) => perBuy(x) > 0 && perSell(x) / perBuy(x) >= 2,
    outmoney: (x) => N(x.Sell_I_Volume) > N(x.Buy_I_Volume),
    bigbuy: (x) => perBuy(x) * N(x.pc) >= 5e9, // سرانه خرید بالای ۵۰۰ میلیون تومان
    nearq: (x) => N(x.tmax) > 0 && N(x.pl) >= N(x.tmax) * 0.99 && !FILTERS.qbuy(x),
    turn: (x) => N(x.plp) > 0 && N(x.pcp) < 0,
    demand: (x) => sum5(x, "qo") > 0 && sum5(x, "qd") >= 3 * sum5(x, "qo"),
    volume: (x) => N(x.bvol) > 1 && N(x.tvol) >= 3 * N(x.bvol),
});
const pct = (a, b) => (a && b ? ((a - b) / b) * 100 : 0);
const brief = (r) => ({ id: r.id, s: r.s, n: r.n, last: r.last, p: r.vol ? pct(r.last, r.prev) : 0, val: r.val, sec: r.sec });
// امتیاز تابلو (۰ تا ۱۰۰): چهار معیار امروز با وزن برابر
const clamp = (v) => Math.max(0, Math.min(1, v));
function score(r) {
    const x = r.x, power = perSell(x) ? perBuy(x) / perSell(x) : 0, vol = N(x.bvol) > 1 ? N(x.tvol) / N(x.bvol) : 0;
    const p = pct(r.last, r.prev);
    return { ...brief(r), power, vol, pe: N(x.pe) || 0, score: Math.round(25 * (clamp((p + 5) / 10) + clamp(power / 2) + clamp(vol / 3) + (N(x.pe) > 0 ? clamp((30 - N(x.pe)) / 25) : 0))) };
}
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json;charset=utf-8", "cache-control": "no-store" } });

// احراز هویت ایتا: اعتبارسنجی initData با HMAC-SHA256
async function hmac(key, msg, usage = "sign", sig) {
    const e = new TextEncoder();
    const k = await crypto.subtle.importKey("raw", typeof key === "string" ? e.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, [usage]);
    return usage === "sign" ? crypto.subtle.sign("HMAC", k, e.encode(msg)) : crypto.subtle.verify("HMAC", k, sig, e.encode(msg));
}
async function validate(raw, token) {
    const p = new URLSearchParams(raw), hash = p.get("hash") || "";
    if (!token || !/^[0-9a-f]{64}$/i.test(hash)) return null;
    p.delete("hash");
    const text = [...p].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + "=" + v).join("\n");
    const sig = Uint8Array.from(hash.match(/../g), (h) => parseInt(h, 16));
    if (!(await hmac(await hmac("WebAppData", token), text, "verify", sig))) return null;
    if (!(Date.now() / 1000 - Number(p.get("auth_date")) <= 3600)) return null;
    try { return JSON.parse(p.get("user")); } catch { return null; }
}
// ورود کاربر و ارسال پیام خوش‌آمدگویی
async function auth(request) {
    const token = process.env.BOT_TOKEN, body = await request.json().catch(() => ({}));
    const user = await validate(String(body.initData || ""), token);
    if (!user) return json({ error: "unauthorized" }, 401);
    let sent = false;
    if (body.welcome) {
        const r = await fetch("https://eitaayar.ir/api/app/sendMessage", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ token, chat_id: user.id, text: "**به دیده‌بان بورس خوش آمدید**\nنمادها را دنبال کنید، فیلترها را ببینید و سبد خود را بسازید." }),
        });
        const d = await r.json().catch(() => ({}));
        sent = d.ok === true && d.result === "success";
    }
    return json({ ok: true, sent });
}

export default function handler(request) {
    const u = new URL(request.url);
    if (u.searchParams.has("__path")) {
        u.pathname = "/" + u.searchParams.get("__path");
        u.searchParams.delete("__path");
    }
    return handleRequest(new Request(u, request));
}

async function handleRequest(request) {
    const u = new URL(request.url), q = (k) => u.searchParams.get(k) || "";
    try {
        if (u.pathname === "/api/auth" && request.method === "POST") return await auth(request);
        if (u.pathname === "/api/list") {
            if (q("ids")) {
                const found = [];
                for (const id of q("ids").split(",").slice(0, 100)) found.push(await find(id));
                const rows = found.filter((f) => f.r).map((f) => brief(f.r));
                return json({ at: found[0].at, total: rows.length, rows });
            }
            const t = q("t"), text = norm(q("q"));
            const m = await market(t === "bond" || t === "option" ? t : "main");
            let rows = text
                ? m.rows.filter((r) => r.s.includes(text) || r.n.includes(text)).sort((a, b) => (b.s === text) - (a.s === text) || b.val - a.val)
                : m.rows.filter((r) => r.vol && (t === "bond" || t === "option" || r.fund === (t === "fund")));
            const test = FILTERS[q("f")];
            if (test) rows = rows.filter((r) => test(r.x));
            if (q("sec")) rows = rows.filter((r) => r.sec === q("sec"));
            const by = q("sort");
            if (!text) rows.sort(by === "up" ? (a, b) => pct(b.last, b.prev) - pct(a.last, a.prev)
                : by === "down" ? (a, b) => pct(a.last, a.prev) - pct(b.last, b.prev) : (a, b) => b.val - a.val);
            return json({ at: m.at, total: rows.length, rows: rows.slice(0, 100).map(brief) });
        }
        if (u.pathname === "/api/overview") {
            const m = await market("main");
            const o = { at: m.at, up: 0, down: 0, flat: 0, qbuy: 0, qsell: 0, val: 0, flow: 0 }, sec = {};
            for (const r of m.rows) {
                if (!r.vol || r.fund) continue;
                const p = pct(r.last, r.prev), v = N(r.val) || 0;
                o[p > 0 ? "up" : p < 0 ? "down" : "flat"]++;
                if (FILTERS.qbuy(r.x)) o.qbuy++;
                if (FILTERS.qsell(r.x)) o.qsell++;
                o.val += v;
                o.flow += (N(r.x.Buy_I_Volume || 0) - N(r.x.Sell_I_Volume || 0)) * N(r.x.pc || 0);
                const g = sec[r.sec] || (sec[r.sec] = { name: r.sec, val: 0, sum: 0 });
                g.val += v; g.sum += p * v;
            }
            const stocks = m.rows.filter((r) => r.vol && !r.fund);
            o.avg = stocks.reduce((a, r) => a + pct(r.last, r.prev), 0) / (stocks.length || 1);
            o.top = stocks.sort((a, b) => b.val - a.val).slice(0, 10).map(brief);
            o.sectors = Object.values(sec).filter((g) => g.name && g.val).sort((a, b) => b.val - a.val).slice(0, 18).map((g) => ({ name: g.name, val: g.val, p: g.sum / g.val }));
            return json(o);
        }
        if (u.pathname === "/api/compare") {
            const m = await market("main"), text = norm(q("q"));
            const stocks = m.rows.filter((r) => r.vol && !r.fund);
            const hit = text && stocks.find((r) => r.s === text);
            const sec = hit ? hit.sec : q("sec");
            const rows = stocks.filter((r) => !sec || r.sec === sec).map(score).sort((a, b) => b.score - a.score).slice(0, 60);
            return json({ at: m.at, sec, sectors: [...new Set(stocks.map((r) => r.sec).filter(Boolean))].sort(), rows });
        }
        if (u.pathname === "/api/symbol") {
            const f = await find(q("id"));
            return f.r ? json({ at: f.at, r: full(f.r) }) : json({ error: "not_found" }, 404);
        }
        if (u.pathname === "/api/history") {
            const f = await find(q("id"));
            return f.r ? json({ v: await history(f.r) }) : json({ error: "not_found" }, 404);
        }
    } catch (e) {
        return json({ error: String((e && e.message) || e) }, 502);
    }
    const link = String(process.env.APP_LINK || "");
    const safe = /^https:\/\/eitaa\.com\/[\w\/]+$/.test(link) ? link : "";
    return new Response(HTML.replace("__APP_LINK__", safe), { headers: {
        "content-type": "text/html;charset=utf-8",
        "content-security-policy": "frame-ancestors 'self' https://web.eitaa.com",
    } });
}

const HTML = String.raw`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>دیده‌بان بورس</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/vazirmatn@33.0.3/Vazirmatn-font-face.css">
<script src="https://developer.eitaa.com/eitaa-web-app.js"></script>
<style>
:root{--bg:#f3f5f9;--pn:#fff;--ink:#111a2e;--mut:#6b768c;--ln:#e4e8f0;--up:#0a8f63;--dn:#d63a4a;--ac:#3550d8}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0b101c;--pn:#151c2c;--ink:#eaeefa;--mut:#8b96b0;--ln:#252e44;--up:#35c995;--dn:#ff6b7a;--ac:#6f86ff;color-scheme:dark}}
:root[data-theme=dark]{--bg:#0b101c;--pn:#151c2c;--ink:#eaeefa;--mut:#8b96b0;--ln:#252e44;--up:#35c995;--dn:#ff6b7a;--ac:#6f86ff;color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0 auto;max-width:640px;background:var(--bg);color:var(--ink);font:14px/1.8 Vazirmatn,Tahoma,sans-serif;padding:var(--tg-safe-area-inset-top,0px) 12px calc(80px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));padding-top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px));min-height:var(--tg-viewport-stable-height,100dvh)}
header{padding:14px 2px;display:flex;justify-content:space-between;align-items:center}header b{font-size:20px;font-weight:900}
input,button{font:inherit;color:inherit;border:1px solid var(--ln);background:var(--pn);border-radius:12px;padding:8px 14px}
input{width:100%;min-width:0}button{cursor:pointer}button.on{background:var(--ac);border-color:var(--ac);color:#fff}
.bar{display:flex;gap:6px;overflow-x:auto;margin-top:8px;scrollbar-width:none}.bar button{white-space:nowrap;border-radius:20px;padding:5px 13px}
.card{background:var(--pn);border:1px solid var(--ln);border-radius:16px;padding:12px 14px;margin-top:10px}
.hero{background:linear-gradient(135deg,#1d2b64,#3550d8);color:#fff;border:0}.hero .mut{color:#cdd6ff}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}
.row{display:flex;justify-content:space-between;gap:10px;cursor:pointer}
.mut,small{color:var(--mut);font-size:12px}.e{text-align:left}
.n{direction:ltr;unicode-bidi:isolate;display:inline-block}.up{color:var(--up)}.dn{color:var(--dn)}
.big{font-size:28px;font-weight:900}
.meter{display:flex;height:8px;border-radius:4px;overflow:hidden;background:var(--ln);margin:6px 0}
.heat{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}.heat button{border:0;color:#fff;font-size:12px;min-width:30%;border-radius:10px;padding:10px 6px}
table{width:100%;border-collapse:collapse;font-size:12px;text-align:center}td,th{padding:4px 2px;border-bottom:1px solid var(--ln)}
.form{display:flex;gap:6px;margin-top:6px}.form button{white-space:nowrap}
svg{width:100%;height:120px;direction:ltr}
nav{position:fixed;bottom:0;left:0;right:0;max-width:640px;margin:auto;display:flex;gap:6px;background:var(--pn);border-top:1px solid var(--ln);padding:8px 8px calc(8px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}
nav button{flex:1;border:0}
nav{bottom:calc(10px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));left:12px;right:12px;max-width:616px;background:linear-gradient(135deg,#4b3fd6,#3a2fa8);border:0;border-radius:22px;padding:8px;box-shadow:0 8px 24px #3a2fa855}
nav button{background:none;color:#ffffffb3;padding:6px 2px}nav button.on{background:#ffffff2e;color:#fff}
.sym{min-width:52px;height:44px;padding:0 4px;border-radius:14px;background:color-mix(in srgb,var(--ac) 12%,transparent);color:var(--ac);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px}
.who{display:flex;gap:10px;align-items:center;flex:1;min-width:0}.row{align-items:center}
.act{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.act button{border:0;color:#fff;text-align:right;border-radius:18px;padding:14px;background:linear-gradient(135deg,#3b82f6,#5b5fe8)}
.act button.wide{grid-column:1/-1;background:linear-gradient(135deg,#a43be0,#c45be8)}.act small{color:#ffffffcc;display:block}
.scroll{overflow-x:auto;padding:0}.scroll td,.scroll th{white-space:nowrap;padding:8px}
.donut{width:150px;height:150px;border-radius:50%;margin:8px auto;-webkit-mask:radial-gradient(circle,transparent 52px,#000 53px);mask:radial-gradient(circle,transparent 52px,#000 53px)}
select{font:inherit;color:inherit;background:var(--pn);border:1px solid var(--ln);border-radius:12px;padding:8px;width:100%;margin-top:8px}
</style></head><body>
<header><b id="hello">دیده‌بان بورس</b><small id="at"></small></header>
<div id="alerts"></div>
<div class="card" id="notify" hidden>برای دریافت پیام‌های برنامه، اجازه‌ی ارسال پیام بدهید. <button id="allow">فعال‌سازی</button></div>
<main id="market">در حال دریافت بازار…</main>
<main id="symbols" hidden>
<input id="q" type="search" placeholder="جستجوی نماد یا شرکت" aria-label="جستجوی نماد">
<div class="bar" id="types"></div><div class="bar" id="filters"></div><div class="bar" id="sorts"></div>
<div id="list"></div></main>
<main id="folio" hidden></main>
<main id="compare" hidden><input id="cq" type="search" placeholder="نماد را بنویسید تا با هم‌صنعت‌ها مقایسه شود"><select id="csec" aria-label="صنعت"></select>
<p class="mut">امتیاز تابلو از تغییر قیمت، قدرت خریدار، حجم و P/E امروز ساخته می‌شود و پیشنهاد خرید نیست.</p><div class="card scroll" id="ctable"></div></main>
<main id="page" hidden><button id="back">بازگشت</button> <button id="star"></button> <button id="share">اشتراک‌گذاری</button><div id="info"></div><div class="card" id="chart"></div><div id="my"></div></main>
<p><small>داده‌ها با تأخیر دریافت می‌شوند و این برنامه توصیه‌ی خرید یا فروش نیست.</small></p>
<nav id="nav"></nav>
<script>
var E=window.Eitaa&&window.Eitaa.WebApp,APP='__APP_LINK__';if(E&&(E.version==='0.0'||!E.initData))E=null;
function theme(){document.documentElement.dataset.theme=E.colorScheme;var c=E.colorScheme==='dark'?'#0b101c':'#f3f5f9';try{E.setHeaderColor(c);E.setBackgroundColor(c)}catch(e){}}
if(E){try{E.ready();E.expand();theme();E.onEvent('themeChanged',theme)}catch(e){}}
var tab='market',t='stock',sort='val',flt='',sec='',cur='',seq=0,timer;
function $(i){return document.getElementById(i)}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function num(x){return '<span class="n">'+Math.round(Number(x||0)).toLocaleString('fa-IR')+'</span>'}
function money(x){var a=Math.abs(x);return a>=1e10?num(x/1e10)+' میلیارد تومان':num(x/1e7)+' میلیون تومان'}
function cls(p){return p>0?'up':p<0?'dn':''}
function per(p){return '<span class="n '+cls(p)+'">'+(p>0?'+':'')+p.toFixed(2)+'%</span>'}
function get(k,d){try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function getj(u){return fetch(u).then(function(r){return r.json()}).then(function(d){if(d.error)throw new Error(d.error);return d})}
function fail(id){return function(e){$(id).textContent='داده دریافت نشد: '+e.message}}
function stamp(a){$('at').textContent='دریافت: '+new Date(a).toLocaleTimeString('fa-IR')}
function row(r,extra){return '<div class="card row" data-id="'+esc(r.id)+'"><div class="who"><span class="sym">'+esc(r.s)+'</span><small>'+esc(r.n)+'</small></div><div class="e"><b>'+num(r.last)+'</b> '+per(r.p)+'<br><small>'+(extra||money(r.val))+'</small></div></div>'}
function chips(id,items,val,set){var b=$(id),x=b.scrollLeft;b.innerHTML='';items.forEach(function(i){var e=document.createElement('button');e.textContent=i[1];if(i[0]===val)e.className='on';e.onclick=function(){set(i[0])};b.appendChild(e)});b.scrollLeft=x}
function pick(f){return function(v){f(v);draw();load()}}
function draw(){
chips('nav',[['market','خانه'],['symbols','نمادها'],['compare','مقایسه'],['folio','سبد من']],tab,function(v){go(v)});
chips('types',[['stock','سهام'],['fund','صندوق'],['option','اختیار'],['bond','اوراق'],['w','دیده‌بان من']],t,pick(function(v){t=v;sec=''}));
var f=[['','همه'],['qbuy','صف خرید'],['qsell','صف فروش'],['nearq','نزدیک صف خرید'],['power','خریدار قوی'],['spower','فروشنده قوی'],['bigbuy','سرانه خرید بالا'],['money','ورود پول حقیقی'],['outmoney','خروج پول حقیقی'],['demand','تقاضای سنگین'],['volume','حجم بالا'],['turn','آخرین مثبت، پایانی منفی'],['gap','آخرین بالای پایانی'],['rebound','برگشت از کف'],['value','P/E پایین']];
if(sec)f.unshift(['sec','✕ '+sec]);
chips('filters',f,flt,pick(function(v){if(v==='sec')sec='';else flt=v}));
chips('sorts',[['val','بیشترین ارزش'],['up','بیشترین رشد'],['down','بیشترین افت']],sort,pick(function(v){sort=v}))}
function go(v){tab=v;cur='';try{E.BackButton.hide()}catch(e){}show(v);draw();load();scrollTo(0,0)}
function show(v){['market','symbols','compare','folio','page'].forEach(function(i){$(i).hidden=i!==v})}
function load(){if(cur)return detail();if(tab==='market')overview();else if(tab==='folio')folio();else if(tab==='compare')compare();else list()}
function overview(){getj('/api/overview').then(function(d){stamp(d.at);var n=d.up+d.down+d.flat||1;
$('market').innerHTML='<div class="act"><button data-go="symbols">تحلیل تک سهم<small>تابلوخوانی یک نماد</small></button><button data-go="compare">مقایسه‌ی صنعت<small>امتیاز نمادها کنار هم</small></button><button class="wide" data-go="folio">سبد من<small>سود، زیان و ترکیب صنایع</small></button></div><div class="card">میانگین تغییر سهام (هم‌وزن، محاسبه‌ی برنامه): '+per(d.avg)+'</div><div class="card hero"><div class="mut">ارزش معاملات سهام</div><div class="big">'+money(d.val)+'</div><div class="mut">خالص پول حقیقی (تقریبی)</div><b>'+money(d.flow)+'</b></div>'+
'<div class="card">مثبت '+num(d.up)+' ، منفی '+num(d.down)+'<div class="meter"><i style="width:'+d.up/n*100+'%;background:var(--up)"></i><i style="width:'+d.flat/n*100+'%"></i><i style="width:'+d.down/n*100+'%;background:var(--dn)"></i></div><span class="up">صف خرید '+num(d.qbuy)+'</span> ، <span class="dn">صف فروش '+num(d.qsell)+'</span></div>'+
'<div class="card"><b>نقشه‌ی صنایع</b><div class="heat">'+d.sectors.map(function(g){return '<button data-sec="'+esc(g.name)+'" style="flex:'+Math.max(1,Math.round(g.val/d.val*100))+' 1 30%;background:'+(g.p>=0?'#0a7d58':'#c03342')+';opacity:'+Math.min(1,.65+Math.abs(g.p)/8)+'">'+esc(g.name)+'<br>'+'<span class="n">'+g.p.toFixed(2)+'%</span></button>'}).join('')+'</div></div><p><b>۱۰ سهم برتر امروز از نظر ارزش معاملات</b></p>'+d.top.map(function(r){return row(r)}).join('')}).catch(fail('market'))}
var csec='';
function compare(){var q=$('cq').value.trim();getj('/api/compare?sec='+encodeURIComponent(csec)+'&q='+encodeURIComponent(q)).then(function(d){stamp(d.at);
if(document.activeElement!==$('csec')){$('csec').innerHTML='<option value="">همه‌ی صنایع</option>'+d.sectors.map(function(n){return '<option'+(n===d.sec?' selected':'')+'>'+esc(n)+'</option>'}).join('')}
var heat=function(v){return 'background:hsla('+Math.max(0,Math.min(1,v))*120+',70%,45%,.2)'};
$('ctable').innerHTML='<table><tr><th>نماد</th><th>امتیاز</th><th>تغییر</th><th>قدرت خریدار</th><th>حجم به مبنا</th><th>P/E</th></tr>'+d.rows.map(function(r){return '<tr data-id="'+esc(r.id)+'"><td><b>'+esc(r.s)+'</b></td><td style="'+heat(r.score/100)+'">'+num(r.score)+'</td><td style="'+heat((r.p+5)/10)+'">'+per(r.p)+'</td><td style="'+heat(r.power/2)+'">'+r.power.toFixed(2)+'</td><td style="'+heat(r.vol/3)+'">'+r.vol.toFixed(1)+'</td><td>'+(r.pe||'-')+'</td></tr>'}).join('')+'</table>'}).catch(fail('ctable'))}
function donut(rows,pf){var g={},sum=0;rows.forEach(function(r){var a=pf[r.id];if(!a)return;var v=a[0]*r.last;g[r.sec||'سایر']=(g[r.sec||'سایر']||0)+v;sum+=v});if(!sum)return'';
var c=['#6366f1','#f59e0b','#10b981','#ec4899','#0ea5e9','#8b5cf6','#64748b'],at=0,parts=[],legend='';
Object.keys(g).sort(function(a,b){return g[b]-g[a]}).forEach(function(k,i){var w=g[k]/sum*100,col=c[i%c.length];parts.push(col+' '+at+'% '+(at+w)+'%');at+=w;legend+='<div><span style="color:'+col+'">●</span> '+esc(k)+' <span class="n">'+w.toFixed(0)+'%</span></div>'});
return '<div class="card"><b>ترکیب سبد بر اساس صنعت</b><div class="donut" style="background:conic-gradient('+parts.join(',')+')"></div>'+legend+'</div>'}
function list(){var my=++seq,q=$('q').value.trim(),u='/api/list?t='+t+'&sort='+sort+'&f='+flt+'&sec='+encodeURIComponent(sec)+'&q='+encodeURIComponent(q);
if(t==='w'&&!q){var w=get('w',[]);if(!w.length){$('list').innerHTML='<div class="card">دیده‌بان خالی است. نمادی را باز کنید و آن را اضافه کنید.</div>';return}u='/api/list?ids='+w.join(',')}
getj(u).then(function(d){if(my!==seq)return;stamp(d.at);$('list').innerHTML='<p class="mut">'+num(d.total)+' نماد</p>'+(d.rows.map(function(r){return row(r)}).join('')||'نمادی پیدا نشد.')}).catch(fail('list'))}
function folio(){var pf=get('pf',{}),ids=Object.keys(pf);if(!ids.length){$('folio').innerHTML='<div class="card">سبد خالی است. در صفحه‌ی هر نماد تعداد و قیمت خرید را ثبت کنید.</div>';return}
getj('/api/list?ids='+ids.join(',')).then(function(d){stamp(d.at);var v=0,c=0,h=d.rows.map(function(r){var a=pf[r.id];if(!a)return'';var now=a[0]*r.last,cost=a[0]*a[1];v+=now;c+=cost;return row(r,'<span class="'+cls(now-cost)+'">سود/زیان '+money(now-cost)+'</span>')}).join('');
$('folio').innerHTML='<div class="card hero"><div class="mut">ارزش سبد</div><div class="big">'+money(v)+'</div><div>سود/زیان '+money(v-c)+' ('+'<span class="n">'+(c?(v-c)/c*100:0).toFixed(2)+'%</span>)</div></div>'+donut(d.rows,pf)+h}).catch(fail('folio'))}
function star(){$('star').textContent=get('w',[]).indexOf(cur)<0?'☆ افزودن به دیده‌بان':'★ حذف از دیده‌بان'}
function detail(){var id=cur;getj('/api/symbol?id='+id).then(function(d){if(id!==cur)return;var r=d.r,p=r.vol&&r.prev?(r.last-r.prev)/r.prev*100:0;stamp(d.at);
var pb=r.bc>0?r.bi/r.bc:0,ps=r.sc>0?r.si/r.sc:0,pow=ps?pb/ps:0;
$('info').innerHTML='<div class="card"><b>'+esc(r.s)+'</b> <small>'+esc(r.n)+' | '+esc(r.sec)+'</small><div class="big">'+num(r.last)+' '+per(p)+'</div><small>بازه مجاز: '+num(r.min)+' تا '+num(r.max)+' ریال</small></div>'+
'<div class="card"><b>تابلوخوانی حقیقی</b><div>قدرت خریدار به فروشنده: <b class="'+(pow>=1?'up':'dn')+'"><span class="n">'+pow.toFixed(2)+'</span></b></div><div>سرانه خرید: '+money(pb*r.close)+'</div><div>سرانه فروش: '+money(ps*r.close)+'</div><div>ورود پول: '+money(((r.bi||0)-(r.si||0))*r.close)+'</div></div>'+
'<div class="card grid">'+[['پایانی',num(r.close)],['دیروز',num(r.prev)],['اولین',num(r.first)],['تعداد',num(r.cnt)],['کمترین',num(r.lo)],['بیشترین',num(r.hi)],['حجم',num(r.vol)],['ارزش',money(r.val)],['EPS',num(r.eps)],['P/E',r.pe?esc(r.pe):'-']].map(function(x){return '<div><small>'+x[0]+'</small> '+x[1]+'</div>'}).join('')+'</div>'+
'<div class="card"><table><tr><th>تعداد</th><th>حجم</th><th class="up">خرید</th><th class="dn">فروش</th><th>حجم</th><th>تعداد</th></tr>'+r.ob.map(function(o){return '<tr>'+o.map(function(v){return '<td>'+num(v)+'</td>'}).join('')+'</tr>'}).join('')+'</table></div>'}).catch(fail('info'))}
function form(title,a,b,k){var v=get(k,{})[cur]||['',''];return '<div class="card"><b>'+title+'</b><div class="form"><input type="number" id="'+k+'0" placeholder="'+a+'" value="'+v[0]+'"><input type="number" id="'+k+'1" placeholder="'+b+'" value="'+v[1]+'"><button data-save="'+k+'">ثبت</button></div></div>'}
function auth(welcome){fetch('/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({initData:E.initData,welcome:welcome})}).then(function(r){return r.json()}).then(function(d){if(d.sent)put('welcomed',1)}).catch(function(){})}
function allowed(ok){if(!ok)return;$('notify').hidden=true;put('allowed',1);if(!get('welcomed',0))auth(true)}
function ask(){try{E.requestWriteAccess(allowed)}catch(e){}}
function start(){if(!E)return;var u=E.initDataUnsafe||{};if(u.user&&u.user.first_name)$('hello').textContent='سلام، '+u.user.first_name;
if((u.user&&u.user.allows_write_to_pm)||get('allowed',0))allowed(true);else{auth(false);$('notify').hidden=false;$('allow').onclick=ask;if(!get('asked',0)){put('asked',1);ask()}}
var id=String(u.start_param||'');if(/^\w+$/.test(id))open(id)}
function share(){var link=APP?APP+'?startapp='+cur:location.origin,url='https://eitaa.com/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('این نماد را در دیده‌بان بورس ببینید');
if(E){try{E.openEitaaLink(url)}catch(e){}}else window.open(url,'_blank','noopener')}
function open(id){cur=id;show('page');$('info').textContent='در حال دریافت…';$('chart').innerHTML='<button id="cb">نمایش نمودار</button>';
$('my').innerHTML=form('سبد من','تعداد سهم','قیمت خرید (ریال)','pf')+form('هشدار قیمت (فقط وقتی برنامه باز است)','کمتر از','بیشتر از','al');
star();try{E.BackButton.show()}catch(e){}scrollTo(0,0);detail()}
function chart(){var id=cur;$('chart').textContent='…';getj('/api/history?id='+id).then(function(d){var v=d.v.filter(Boolean).map(Number);if(id!==cur)return;if(v.length<2){$('chart').textContent='سابقه‌ای نیست.';return}
var a=Math.min.apply(null,v),b=Math.max.apply(null,v),line=function(s,c){return '<polyline fill="none" stroke="'+c+'" stroke-width="2" points="'+s.map(function(y,i){return y===null?'':(i/(v.length-1)*300)+','+(110-(y-a)/((b-a)||1)*100)}).join(' ')+'"/>'};
var ma=v.map(function(_,i){return i<19?null:v.slice(i-19,i+1).reduce(function(x,y){return x+y})/20});
$('chart').innerHTML='<small>قیمت پایانی '+num(v.length)+' روز؛ خط نارنجی: میانگین ۲۰ روزه</small><svg viewBox="0 0 300 120" preserveAspectRatio="none">'+line(v,'var(--ac)')+line(ma,'#e8952f')+'</svg>'}).catch(fail('chart'))}
function check(){var al=get('al',{}),ids=Object.keys(al);if(!ids.length){$('alerts').innerHTML='';return}
getj('/api/list?ids='+ids.join(',')).then(function(d){$('alerts').innerHTML=d.rows.map(function(r){var a=al[r.id];return a&&((a[0]&&r.last<=a[0])||(a[1]&&r.last>=a[1]))?row(r,'🔔 به قیمت هشدار رسید'):''}).join('')}).catch(function(){})}
document.body.addEventListener('click',function(e){var x=e.target.closest('[data-id],[data-sec],[data-go],[data-save],#back,#star,#share,#cb');if(!x)return;var d=x.dataset;
if(d.id)open(d.id);else if(d.go)go(d.go);else if(d.sec){sec=d.sec;t='stock';flt='';$('q').value='';go('symbols')}
else if(d.save){var k=d.save,o=get(k,{}),a=+$(k+'0').value,b=+$(k+'1').value;if(k==='pf'?a>0&&b>0:a>0||b>0)o[cur]=[a||'',b||''];else delete o[cur];put(k,o);x.textContent='ثبت شد';check()}
else if(x.id==='back')go(tab);else if(x.id==='cb')chart();else if(x.id==='share')share();else{var w=get('w',[]),i=w.indexOf(cur);if(i<0)w.push(cur);else w.splice(i,1);put('w',w);star()}});
try{E.BackButton.onClick(function(){go(tab)})}catch(e){}
$('cq').oninput=function(){clearTimeout(timer);timer=setTimeout(compare,400)};$('csec').onchange=function(){csec=this.value;$('cq').value='';this.blur();compare()};
$('q').oninput=function(){clearTimeout(timer);timer=setTimeout(list,300)};
setInterval(function(){if(!document.hidden){load();check()}},15000);
draw();load();check();start();
</script></body></html>`;
