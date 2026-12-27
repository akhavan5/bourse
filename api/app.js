export const config = { runtime: "edge", regions: ["fra1"] };
// دیده‌بان بورس - ورسل (api/app.js) - منبع داده: BrsApi
// ===== تنظیمات (اگر همین نام در Vercel → Environment Variables باشد، آن اولویت دارد) =====
const CONFIG = {
    BOT_TOKEN: "80644388:ajtHqEO&#O-xpdACdyhXB-g6DuAr0skp-ATsK&BPuaF-I$3VrTZeR1-6ln*AqYD9^-WeCEj7LzN2-DMf/PbluMo-54L73ccOsN-MoKZhsNJRa-XvT0,L2FA8-WhE(VXfI9z-yb1So9)T6[-iG8vjB1XGC-nvuQ$5H5r{-#P!C7I{t8B-b2vtgq3*og-QXmkYU[98g-DxHGwR9mW?-b%3O",            // توکن همین برنامک بورس در ایتا
    APP_LINK: "https://eitaa.com/sooznbaran_app/bourse",             // مثل https://eitaa.com/نام_ربات/نام_برنامک
    PAID: "1",                // «1» = سهمیه و اشتراک؛ تا توکن و ردیس خالی باشند خاموش می‌ماند
    FREE_DAILY: "3",          // استفاده‌ی رایگان روزانه
    KV_REST_API_URL: "",      // آدرس REST از Upstash Redis
    KV_REST_API_TOKEN: "",    // توکن REST از Upstash Redis
    PAY_PIN: "D21B4E68306EDF0D65CF", // پین آقای پرداخت (آزمایش: sandbox)
    PAY_CALLBACK: "https://pptsaz.ir", // دامنه‌ی ثبت‌شده در آقای پرداخت (رله)
    PAY_APP: "bourse",        // نام این برنامه در رله
    SITE: "",                 // آدرس این برنامه؛ خالی = خودکار
    EXA_DAILY: "100",         // سقف تقریبی تحلیل روزانه
};
const env = (k, d = "") => String(process.env[k] || CONFIG[k] || d).trim();
const KEY = process.env.BRS_KEY || "BK7LHUpHBCbSVpmp7LkUaxePRU6YZEx7";
const BASE = "https://Api.BrsApi.ir/Tsetmc/";
const SRC = { main: "AllSymbols.php?type=1", bond: "AllSymbols.php?type=4", option: "Option.php?" };
const url = (p) => BASE + p + "&key=" + KEY;
// چرخش کلیدهای BrsApi: متغیر BRS_KEYS (اگر تنظیم شده باشد) جای فهرست زیر را می‌گیرد
const KEYS = (process.env.BRS_KEYS || "").split(/[\s,]+/).filter(Boolean);
if (!KEYS.length) KEYS.push(
    "BK7LHUpHBCbSVpmp7LkUaxePRU6YZEx7",
    "BAFVYdQ1ReiXcEg12k5XM64YHmhiBARi",
    "BWc5zB7ZhWrufhHWfN87CpjJ5V5tzfTN",
    "Bk7NdXqbhLFGqURJkea7T8yhUTZyjR2U",
    "BRFbTSYscEZ4DwBxeWhmrTTGza5QxWEs",
    "BDYtM7yLWaTjRzCTqkcfDA7jZ42SYdAU",
    "BTpRfRV9WkD7SBKP3D58FWpQbJBczZzJ",
    "BL5LP6c7r9PpQcHARwEuzEUkUnSpJDwX",
    "BQv5EcvDgMVK3xQybTZNszGU5gxWQPv2",
    "Bkw5Jpbmc8VXSG5VaSKLSSZdhDgBkUbS"
);
const rest = new Map(); // کلید محدودشده برای همان سرویس تا چه زمانی کنار گذاشته شود
let turn = 0;
async function brs(link, init) {
    const service = link.split("?")[0], start = turn++ % KEYS.length;
    const order = KEYS.map((_, i) => KEYS[(start + i) % KEYS.length]);
    const ready = order.filter((k) => !(rest.get(service + k) > Date.now()));
    let res;
    for (const k of ready.length ? ready : order.slice(0, 1)) {
        res = await fetch(link.replace("key=" + KEY, "key=" + encodeURIComponent(k)), init);
        if (![401, 402, 403, 429].includes(res.status)) return res;
        rest.set(service + k, Date.now() + (res.status === 429 ? 300000 : 3600000));
    }
    return res;
}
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
    const r = await brs(link, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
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
        id: r.id, s: r.s, n: r.n, sec: r.sec, bi: x.Buy_I_Volume, si: x.Sell_I_Volume, bc: x.Buy_CountI, sc: x.Sell_CountI, nb: x.Buy_N_Volume, ns: x.Sell_N_Volume, nbc: x.Buy_CountN, nsc: x.Sell_CountN, tags: Object.keys(FILTERS).filter((k) => FILTERS[k](x)), last: r.last, prev: r.prev, vol: r.vol, val: r.val,
        close: x.pc, first: x.pf, lo: x.pmin, hi: x.pmax, min: x.tmin, max: x.tmax, cnt: x.tno, eps: x.eps, pe: x.pe,
        opt: x.base_l18 ? { base: norm(x.base_l18), baseId: String(x.base_id), call: x.type === "call", strike: x.price_strike, end: x.date_end, days: x.day_remain, size: x.size_contract, oi: x.interest_open, basePrice: x.base_pl } : null,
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
    const name = encodeURIComponent(r.x.l18);
    let v;
    try { // کندل روزانه‌ی تعدیل‌شده
        const d = await get(url("Candlestick.php?type=3&l18=" + name));
        v = d.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-90).map((x) => [x.open, x.high, x.low, x.close, x.volume].map(Number));
    } catch (e) { // اگر کندل در دسترس نبود، تاریخچه‌ی تعدیل‌نشده
        const d = await get(url("History.php?type=0&l18=" + name));
        v = d.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-90).map((x) => [x.pf, x.pmax, x.pmin, x.pc, x.tvol].map(Number));
    }
    hist[r.id] = { at: Date.now(), v };
    return v;
}

// کامودیتی: BrsApi، کش ده دقیقه‌ای
let commod;
async function commodity() {
    if (commod && Date.now() - (commod.tried || commod.at) < 600000) return commod;
    try {
        const r = await brs("https://Api.BrsApi.ir/Market/Commodity.php?key=" + KEY, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
        const d = await r.json();
        if (!r.ok || !(d.metal_precious || d.metal_base || d.energy)) throw new Error("BrsApi commodity " + r.status);
        commod = { at: Date.now(), groups: [["فلزات گرانبها", d.metal_precious], ["فلزات اساسی", d.metal_base], ["انرژی", d.energy]].map(([name, list]) => ({ name, rows: (list || []).map((x) => ({ n: x.name, price: Number(x.price), p: Number(x.change_percent) || 0 })) })) };
        return commod;
    } catch (e) {
        if (commod) { commod.tried = Date.now(); return commod; }
        throw e;
    }
}

// شاخص، جزئیات نماد و NAV: کش مشترک؛ در خطا آخرین داده برمی‌گردد
const memo = {};
async function cached(key, ms, fn) {
    const c = memo[key];
    if (c && Date.now() - (c.tried || c.at) < ms) return c.v;
    try {
        const v = await fn();
        memo[key] = { at: Date.now(), v };
        return v;
    } catch (e) {
        if (c) { c.tried = Date.now(); return c.v; }
        throw e;
    }
}
async function one(path, field) {
    const r = await brs(url(path), { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
    let d = await r.json();
    if (Array.isArray(d)) d = d[0];
    if (!r.ok || !d || d[field] === undefined) throw new Error("BrsApi " + r.status);
    return d;
}
async function indexes() {
    const list = await Promise.allSettled([[1, "شاخص بورس"], [2, "شاخص فرابورس"]].map(async ([type, name]) => {
        const d = await cached("ix" + type, ttl("main"), () => one("Index.php?type=" + type, "index"));
        return { name, v: Number(d.index), c: Number(d.index_change), ew: Number(d.index_equalWeight) || 0, ewc: Number(d.index_equalWeight_change) || 0, mv: Number(d.mv || d.mv_main) || 0, date: d.date, time: d.time };
    }));
    return { rows: list.filter((x) => x.status === "fulfilled").map((x) => x.value) };
}
async function extra(r) {
    const q = "l18=" + encodeURIComponent(r.x.l18);
    const [info, nav] = await Promise.allSettled([
        cached("s" + r.id, 3600000, async () => {
            const d = await one("Symbol.php?" + q, "l18");
            const keys = ["state", "m_board", "mv", "ff", "z", "tvol_avg_1m", "g_pe", "ps", "pmin_1w", "pmax_1w", "pmin_1y", "pmax_1y"];
            return { ...Object.fromEntries(keys.map((k) => [k, d[k]])), assembly: (d.assembly || []).slice(0, 3).map((a) => ({ t: a.title, d: a.date_publish })) };
        }),
        r.fund && !r.x.base_l18 ? cached("n" + r.id, ttl("main"), () => one("Nav.php?" + q, "predtran")) : Promise.resolve(null),
    ]);
    return { info: info.value || null, nav: nav.value || null };
}

// سررسیدهای ۵ روز آینده، گروه‌بندی بر اساس تاریخ و دارایی پایه
function expiries(rows) {
    const days = new Map();
    for (const { x } of rows) {
        const left = Number(x.day_remain);
        if (x.day_remain === undefined || !(left >= 0 && left <= 5)) continue;
        if (!days.has(left)) days.set(left, { left, date: x.date_end, bases: new Map() });
        const b = days.get(left).bases, id = String(x.base_id);
        if (!b.has(id)) b.set(id, { id, s: norm(x.base_l18), n: 0 });
        b.get(id).n++;
    }
    return [...days.values()].sort((a, b) => a.left - b.left).map((d) => ({ ...d, bases: [...d.bases.values()] }));
}
// ریزمعاملات: فقط خلاصه به گوشی فرستاده می‌شود
async function trades(r) {
    return cached("t" + r.id, ttl("main"), async () => {
        const res = await brs(url("Transaction.php?l18=" + encodeURIComponent(r.x.l18)), { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
        const d = await res.json();
        if (!res.ok || !Array.isArray(d)) throw new Error("BrsApi " + res.status);
        const list = d.filter((t) => !Number(t.canceled)).sort((a, b) => a.row - b.row).map((t) => ({ t: t.time, v: Number(t.volume), p: Number(t.price) }));
        const vol = list.reduce((sum, t) => sum + t.v, 0);
        return { n: list.length, vol, avg: list.length ? vol / list.length : 0, last: list.slice(-15).reverse(), big: [...list].sort((a, b) => b.v - a.v).slice(0, 5) };
    });
}

// بورس کالا (IME)
const IME = { cert: "Certificate", fund: "Fund", future: "Futures", option: "Option", physical: "Physical" };
const jalali = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US-u-ca-persian", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(t).map((x) => [x.type, x.value]));
    return p.year + "-" + p.month + "-" + p.day;
};
function imeRow(k, x) {
    const n = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
    const book = (pre) => [1, 2, 3].map((i) => [n(x[pre + "qd" + i]), n(x[pre + "pd" + i]), n(x[pre + "po" + i]), n(x[pre + "qo" + i])]);
    const rial = (v) => (n(v) === null ? null : n(v) * 1000);
    if (k === "cert") return { t: x.commodity, s: x.contract_description, price: n(x.pl), p: n(x.plp), val: rial(x.tval), info: [["کد", x.contract_code], ["قیمت دیروز", n(x.py)], ["کمترین", n(x.pmin)], ["بیشترین", n(x.pmax)], ["حجم", n(x.tvol)], ["تعداد معاملات", n(x.tno)]], book: book("") };
    if (k === "fund") return { t: x.l18, s: x.l30, price: n(x.pl), p: n(x.plp), val: n(x.tval), info: [["قیمت پایانی", n(x.pc)], ["کمترین", n(x.pmin)], ["بیشترین", n(x.pmax)], ["حجم", n(x.tvol)], ["خرید حقیقی", n(x.Buy_I_Volume)], ["فروش حقیقی", n(x.Sell_I_Volume)]], book: book("") };
    if (k === "future") return { t: x.contract_code, s: x.contract_description, price: n(x.pl), p: n(x.plp), val: rial(x.tval), info: [["سررسید", x.date_end], ["روز مانده", n(x.day_remain)], ["تسویه لحظه‌ای", n(x.pls)], ["موقعیت باز", n(x.interest_open)], ["وجه تضمین اولیه", n(x.margin_initial)], ["حجم", n(x.tvol)]], book: book("") };
    if (k === "physical") {
        const base = n(x.price_base_offer), pc = n(x.pc);
        return { t: x.l30, s: x.producer, price: pc, p: base && pc ? ((pc - base) / base) * 100 : null, val: rial(x.tval), info: [["تاریخ معامله", x.date_trade], ["تالار", x.market_hall], ["قیمت پایه", base], ["ارز", x.currency], ["عرضه", n(x.volume_offer)], ["تقاضا", n(x.demand)], ["حجم قرارداد", n(x.volume_contract)], ["واحد", x.unit], ["تحویل", x.date_delivery], ["کارگزار", x.broker]] };
    }
}
// هر ردیف اختیار کالا دو قرارداد دارد: خرید و فروش
function imeOptions(list) {
    return list.flatMap((x) => ["call_", "put_"].map((pre) => {
        const g = (k) => x[pre + k], n = (v) => (v === null || v === undefined ? null : Number(v));
        return { t: g("contract_code"), s: g("contract_description"), price: n(g("pl")), p: n(g("pl")) ? n(g("plp")) : null, val: n(g("tval")) === null ? null : n(g("tval")) * 1000, oi: n(g("interest_open")) || 0, tno: n(g("tno")) || 0,
            info: [["قیمت اعمال", n(x.price_strike)], ["سررسید", g("date_end")], ["روز مانده", n(g("day_remain"))], ["آخرین تسویه", n(g("py"))], ["موقعیت باز", n(g("interest_open"))], ["وجه تضمین", n(g("margin_required"))], ["حجم", n(g("tvol"))]],
            book: [1, 2, 3].map((i) => [n(g("qd" + i)), n(g("pd" + i)), n(g("po" + i)), n(g("qo" + i))]) };
    })).filter((r) => r.t && (r.tno || r.oi));
}
async function ime(k) {
    return cached("ime" + k, k === "physical" ? 3600000 : 600000, async () => {
        const range = k === "physical" ? "&date_start=" + jalali(Date.now() - 3 * 86400000) + "&date_end=" + jalali(Date.now()) : "";
        const res = await brs("https://Api.BrsApi.ir/IME/" + IME[k] + ".php?key=" + KEY + range, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
        const d = await res.json();
        const list = Array.isArray(d) ? d : d && d.status === "no_data" ? [] : d && d.data;
        if (!res.ok || !Array.isArray(list)) throw new Error("BrsApi IME " + ((d && d.status) || res.status));
        const rows = k === "option" ? imeOptions(list) : list.map((x) => imeRow(k, x));
        return { at: Date.now(), rows: rows.sort((a, b) => (b.val || 0) - (a.val || 0)).slice(0, 200) };
    });
}

// ===== تحلیل خبری با Exa Deep؛ متغیر EXA_API_KEY (اگر تنظیم شده باشد) جای فهرست زیر را می‌گیرد =====
const EXA_KEYS = (process.env.EXA_API_KEY || "").split(/[\s,;]+/).filter(Boolean);
if (!EXA_KEYS.length) EXA_KEYS.push(
    "exa_sk_1cmy010cm9pqraf4ploejc1nzoYmHLu362Br9KLFELtQTdvsoybTviAfgNrxJU9hxxGbeANWeiqN",
    "exa_sk_1cmy013v8dobfp5s89exium5cpdx4oCTZQu7x6cHj6GVbH4yA3mzfPD194VRxRj270XjvAJ4UWFv",
    "exa_sk_1cmy016nt16caschft11b7m0wqih1KyCKTL7KlFQC1UgjYSaHGzTTLlYdzv6mZ7RtCUMdALMryUn",
    "exa_sk_1cmy01eqijbmyybpt30rop618l8deYbz1Y9qYZXEkihueN7De7E4dhLFF3aWi1jdssv9sAKyi0JU"
);
const exaRest = new Map();
let exaDay = "", exaUsed = 0;
const EXA_DAILY = Number(env("EXA_DAILY")) || 100; // سقف تقریبی روزانه در هر نمونه‌ی سرور
async function exaDeep(query) {
    const day = new Date().toISOString().slice(0, 10);
    if (day !== exaDay) { exaDay = day; exaUsed = 0; }
    if (exaUsed >= EXA_DAILY) throw new Error("سقف تحلیل امروز پر شده است");
    exaUsed++;
    const body = JSON.stringify({
        query, type: "deep", numResults: 8, moderation: true, userLocation: "IR", excludeDomains: ["iranintl.com"],
        systemPrompt: "Answer in fluent, natural Persian. Use only the search results; never invent numbers, prices or dates. Prefer the most recent information and state its date. Today in Tehran is " + jalali(Date.now()) + " in the Persian (Jalali) calendar; use this exact date for today and do not convert dates yourself.",
        outputSchema: { type: "text", description: "پاسخ کامل به فارسی" },
        contents: { highlights: { maxCharacters: 1000 } },
    });
    const ready = EXA_KEYS.filter((k) => !(exaRest.get(k) > Date.now()));
    for (const k of ready.length ? ready : EXA_KEYS.slice(0, 1)) {
        const r = await fetch("https://api.exa.ai/search", { method: "POST", headers: { "content-type": "application/json", "x-api-key": k }, body, signal: AbortSignal.timeout(23000) });
        if ([401, 402, 403, 429].includes(r.status)) { exaRest.set(k, Date.now() + (r.status === 429 ? 60000 : 3600000)); continue; }
        if (!r.ok) throw new Error("Exa " + r.status);
        const d = await r.json();
        let ans = d.output && d.output.content;
        if (ans && typeof ans === "object") ans = ans.answer || ans.text || ans.summary || "";
        ans = String(ans || "").replace(/\s?\[\d{1,3}\]/g, "").trim().slice(0, 8000);
        if (!ans) throw new Error("پاسخی پیدا نشد");
        return { at: Date.now(), ans };
    }
    throw new Error("کلیدهای Exa در دسترس نیستند");
}
// پرسش‌ها فقط در سرور ساخته می‌شوند تا کسی نتواند از کلیدها برای جستجوی دلخواه استفاده کند
async function aiQuery(kind, arg) {
    if (kind === "market") return "مهم‌ترین اخبار و عوامل امروز بورس تهران، شاخص کل و صنایع پرمعامله";
    if (kind === "world") return "آخرین اخبار و دلایل تغییر قیمت جهانی طلا، مس، فلزات اساسی و نفت امروز";
    if (kind === "coin" && /^[A-Z0-9]{1,10}$/.test(arg)) return "آخرین اخبار و دلایل تغییر قیمت ارز دیجیتال " + arg;
    if (kind === "symbol") {
        const f = await find(arg);
        if (f.r) return "آخرین اخبار، اطلاعیه‌ها و رویدادهای مهم نماد " + f.r.s + " (" + f.r.n + ") در بورس تهران";
    }
    return null;
}

// ===== گزارش بازار از تابلوی لحظه‌ای =====
async function report() {
    const n = (v) => Number(v) || 0;
    const [main, option, index] = await Promise.all([market("main"), market("option").catch(() => null), indexes().catch(() => ({ rows: [] }))]);
    const stocks = main.rows.filter((r) => !r.fund && r.sec && n(r.vol) > 0);
    let pos = 0, neg = 0, value = 0, flow = 0, buyQ = 0, sellQ = 0;
    const secs = new Map(), list = [];
    for (const r of stocks) {
        const x = r.x, f = (n(x.Buy_I_Volume) - n(x.Sell_I_Volume)) * n(x.pc);
        if (r.last > r.prev) pos++; else if (r.last < r.prev) neg++;
        value += n(r.val); flow += f;
        secs.set(r.sec, (secs.get(r.sec) || 0) + f);
        // صف: بهترین سفارش روی سقف یا کف دامنه باشد و طرف مقابل خالی
        const qb = n(x.pd1) && n(x.pd1) >= n(x.tmax) && !n(x.qo1) ? n(x.qd1) * n(x.pd1) : 0;
        const qs = n(x.po1) && n(x.po1) <= n(x.tmin) && !n(x.qd1) ? n(x.qo1) * n(x.po1) : 0;
        buyQ += qb; sellQ += qs;
        list.push({ id: r.id, s: r.s, f, qb, qs });
    }
    const top = (arr, key, sign = 1) => arr.filter((a) => a[key] * sign > 0).sort((a, b) => (b[key] - a[key]) * sign).slice(0, 3).map((a) => ({ id: a.id, s: a.s, v: Math.abs(a[key]) }));
    const industries = [...secs].map(([s, f]) => ({ s, f }));
    let options = null;
    if (option) {
        options = { call: { value: 0, flow: 0, oi: 0 }, put: { value: 0, flow: 0, oi: 0 } };
        for (const { x, val } of option.rows) {
            const o = options[x.type === "call" ? "call" : "put"];
            o.value += n(val); o.oi += n(x.interest_open);
            o.flow += (n(x.Buy_I_Volume) - n(x.Sell_I_Volume)) * n(x.pc) * n(x.size_contract);
        }
    }
    return { at: main.at, index: index.rows, pos, neg, value, flow, buyQ, sellQ, qb: top(list, "qb")[0] || null, qs: top(list, "qs")[0] || null,
        in: top(list, "f"), out: top(list, "f", -1), secIn: top(industries, "f"), secOut: top(industries, "f", -1), options };
}

// ارز دیجیتال: CoinLore (بدون کلید)، کش یک دقیقه‌ای
let coins;
async function crypto100() {
    if (coins && Date.now() - (coins.tried || coins.at) < 60000) return coins;
    try {
        const r = await fetch("https://api.coinlore.net/api/tickers/?start=0&limit=100", { headers: { accept: "application/json" } });
        if (!r.ok) throw new Error("CoinLore " + r.status);
        const rows = (await r.json()).data.map((c) => ({ id: String(c.id), s: c.symbol, n: c.name, rank: Number(c.rank), price: Number(c.price_usd), p: Number(c.percent_change_24h) || 0, week: Number(c.percent_change_7d) || 0, hour: Number(c.percent_change_1h) || 0, btc: Number(c.price_btc) || 0, supply: Number(c.csupply) || 0, total: Number(c.tsupply) || 0, cap: Number(c.market_cap_usd) || 0, vol: Number(c.volume24) || 0 }));
        coins = { at: Date.now(), rows };
    } catch (e) {
        if (!coins) throw e;
        coins.tried = Date.now();
    }
    return coins;
}

// نرخ تتر از نوبیتکس (ریال به تومان)، کش یک دقیقه‌ای
const NOBITEX = "https://apiv2.nobitex.ir/market/stats?srcCurrency=usdt&dstCurrency=rls";
let tether;
async function usdt() {
    if (tether && Date.now() - tether.at < 60000) return tether;
    const r = await fetch(NOBITEX, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error("Nobitex " + r.status);
    const rial = Number((await r.json())?.stats?.["usdt-rls"]?.latest);
    if (!(rial > 0)) throw new Error("پاسخ نامعتبر نوبیتکس");
    return (tether = { at: Date.now(), toman: rial / 10 });
}

// نمای کلی کریپتو: CoinLore + شاخص ترس و طمع Alternative.me، کش پنج دقیقه‌ای
let overviewCoins;
async function cryptoGlobal() {
    if (overviewCoins && Date.now() - overviewCoins.at < 300000) return overviewCoins;
    const load = async (link) => {
        const r = await brs(link, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) });
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
    };
    const [a, b] = await Promise.allSettled([load("https://api.coinlore.net/api/global/"), load("https://api.alternative.me/fng/")]);
    const g = a.status === "fulfilled" ? a.value?.[0] : null, f = b.status === "fulfilled" ? b.value?.data?.[0] : null;
    if (!g && !f) throw new Error("نمای کلی کریپتو دریافت نشد");
    const data = {
        at: Date.now(),
        g: g ? { cap: Number(g.total_mcap), vol: Number(g.total_volume), dom: Number(g.btc_d), capChange: Number(g.mcap_change), volChange: Number(g.volume_change) } : null,
        fear: f ? Number(f.value) : null,
    };
    if (g && f) overviewCoins = data;
    return data;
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
async function validate(raw, token, maxAge = 3600) {
    const p = new URLSearchParams(raw), hash = p.get("hash") || "";
    if (!token || !/^[0-9a-f]{64}$/i.test(hash)) return null;
    p.delete("hash");
    const text = [...p].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + "=" + v).join("\n");
    const sig = Uint8Array.from(hash.match(/../g), (h) => parseInt(h, 16));
    if (!(await hmac(await hmac("WebAppData", token), text, "verify", sig))) return null;
    if (!(Date.now() / 1000 - Number(p.get("auth_date")) <= maxAge)) return null;
    try { return JSON.parse(p.get("user")); } catch { return null; }
}
// ورود کاربر و ارسال پیام خوش‌آمدگویی
async function auth(request) {
    const token = env("BOT_TOKEN"), body = await request.json().catch(() => ({}));
    const user = await validate(String(body.initData || ""), token);
    if (!user) return json({ error: "unauthorized" }, 401);
    let sent = false;
    if (body.welcome) {
        const r = await fetch("https://eitaayar.ir/api/app/sendMessage", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ token, chat_id: user.id, text: "**به دیده‌بان بورس خوش آمدید**\nنمادها را دنبال کنید، فیلترها را ببینید و سبد خود را بسازید." + (env("APP_LINK") ? "\n\n[باز کردن برنامک](" + env("APP_LINK") + ")" : "") }),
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

// ===== اشتراک و سهمیه‌ی روزانه =====
// رایگان: فهرست‌ها، صفحه‌ی اول، اطلاعات اولیه‌ی نمادها، کامودیتی جهانی و رمزارز. سهمیه‌دار: فقط مسیرهای زیر
const METERED = ["/api/ai", "/api/history", "/api/intraday", "/api/holders", "/api/codal", "/api/trades", "/api/ime"];
const PLANS = [
    { id: "base", name: "پایه", price: 190000, days: 30, uses: 20 },
    { id: "pro", name: "حرفه‌ای", price: 340000, days: 30, uses: 50 },
];
const FREE_DAILY = () => Number(env("FREE_DAILY", "3")) || 0;
const redisUrl = () => env("KV_REST_API_URL") || env("UPSTASH_REDIS_REST_URL");
const redisToken = () => env("KV_REST_API_TOKEN") || env("UPSTASH_REDIS_REST_TOKEN");
// فقط وقتی PAID=1 و توکن برنامک و ردیس تنظیم شده باشند روشن می‌شود
const paidOn = () => env("PAID") === "1" && !!(env("BOT_TOKEN") && redisUrl() && redisToken());
async function redis(...cmd) {
    const r = await fetch(redisUrl(), { method: "POST", headers: { authorization: "Bearer " + redisToken() }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(6000) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || d.error) throw new Error("ذخیره‌ساز در دسترس نیست");
    return d.result;
}
const dbGet = async (k) => JSON.parse((await redis("GET", k)) || "null");
const dbSet = (k, v, ...o) => redis("SET", k, JSON.stringify(v), ...o);
const tehranDay = () => new Date(Date.now() + 12600000).toISOString().slice(0, 10);
const active = (sub) => !!(sub && sub.until > Date.now());

// یک واحد مصرف؛ دیدن دوباره‌ی همان مورد در همان روز رایگان است
async function reserve(uid, item) {
    const seen = "seen:" + uid + ":" + tehranDay();
    if (await redis("SISMEMBER", seen, item)) return { done() {}, undo() {} };
    let key, undo;
    if (active(await dbGet("sub:" + uid))) {
        key = "cr:" + uid;
        if ((await redis("DECR", key)) < 0) { await redis("INCR", key); return null; }
        undo = () => redis("INCR", key);
    } else {
        key = "use:" + uid + ":" + tehranDay();
        const n = await redis("INCR", key);
        if (n === 1) await redis("EXPIRE", key, 172800);
        if (n > FREE_DAILY()) { await redis("DECR", key); return null; }
        undo = () => redis("DECR", key);
    }
    return { undo, done: async () => { await redis("SADD", seen, item); await redis("EXPIRE", seen, 172800); } };
}

// درگاه آقای پرداخت؛ PAY_CALLBACK و PAY_APP برای رله‌ی دامنه‌ی ثبت‌شده (اختیاری)
const AP = "https://panel.aqayepardakht.ir";
const trim = (v) => v.replace(/\/+$/, "");
async function payApi(path, data, site) {
    const relay = trim(env("PAY_CALLBACK"));
    const r = await fetch(relay ? relay + "/api/pay/class-ap/" + path : AP + "/api/v2/" + path, {
        method: "POST", body: JSON.stringify(data), signal: AbortSignal.timeout(12000),
        headers: { "content-type": "application/json", accept: "application/json", referer: (relay || site) + "/" },
    });
    const d = await r.json().catch(() => null);
    if (!d) throw new Error("درگاه پرداخت پاسخ نداد");
    return d;
}
async function settle(id, site) {
    const o = /^[A-F0-9]{16}$/.test(id) && (await dbGet("ord:" + id));
    if (!o) return false;
    if (o.paid) return true;
    if (!(await redis("SET", "lock:" + o.uid, 1, "NX", "EX", 30))) return false;
    try {
        const r = await payApi("verify", { pin: env("PAY_PIN"), amount: o.amount, transid: o.transid }, site);
        const code = String(r.code);
        if (!((r.status === "success" && code === "1") || code === "2")) return false;
        if (await redis("SET", "crd:" + o.id, 1, "NX")) { // اعتبار هر سفارش فقط یک بار
            const sub = await dbGet("sub:" + o.uid), same = active(sub) && sub.planId === o.planId;
            await redis(same ? "INCRBY" : "SET", "cr:" + o.uid, o.uses);
            await dbSet("sub:" + o.uid, { planId: o.planId, name: o.name, until: (same ? sub.until : Date.now()) + o.days * 86400000 });
        }
        await dbSet("ord:" + o.id, { ...o, paid: true });
        return true;
    } finally { await redis("DEL", "lock:" + o.uid).catch(() => {}); }
}
const userOf = async (request) => {
    const u = await validate(request.headers.get("x-init") || "", env("BOT_TOKEN"), 86400);
    return u && u.id ? String(u.id) : null;
};
async function billing(request, u) {
    const site = trim(env("SITE") || u.origin);
    if (u.pathname === "/api/pay/back") {
        const ok = await settle(u.searchParams.get("o") || "", site).catch(() => false);
        const link = env("APP_LINK"), safe = /^https:\/\/eitaa\.com\/[\w\/]+$/.test(link);
        // اول تلاش برای بستن مرورگر؛ اگر باز ماند، برگشت به برنامک ایتا (با دکمه هم ممکن است)
        const back = safe
            ? '<p><a href="' + link + '" style="display:inline-block;padding:10px 24px;border-radius:12px;background:#2481cc;color:#fff;text-decoration:none">بازگشت به برنامک ایتا</a></p><script>(function(){function c(){try{Eitaa.WebApp.close()}catch(e){}try{window.close()}catch(e){}}var s=document.createElement("script");s.src="https://developer.eitaa.com/eitaa-web-app.js";s.onload=c;document.head.appendChild(s);c();setTimeout(function(){c();location.replace("' + link + '")},1500)})()</script>'
            : "<p>به ایتا برگردید.</p>";
        const text = ok ? "✅ پرداخت موفق بود و اشتراک فعال شد." : "❌ پرداخت تأیید نشد. اگر مبلغ کم شده، صفحه‌ی اشتراک را در برنامک باز کنید.";
        return new Response('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:16px/2 Tahoma;text-align:center;padding:40px 16px"><p>' + text + "</p>" + back, { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });
    }
    const uid = await userOf(request);
    if (!uid) return json({ error: "اشتراک فقط داخل ایتا در دسترس است" }, 401);
    if (u.pathname === "/api/buy" && request.method === "POST") {
        const b = await request.json().catch(() => ({})), plan = PLANS.find((p) => p.id === b.plan);
        if (!plan) return json({ error: "پلن نامعتبر" }, 400);
        if (!env("PAY_PIN")) return json({ error: "درگاه پرداخت هنوز تنظیم نشده است" }, 503);
        const id = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
        const relay = trim(env("PAY_CALLBACK")), test = env("PAY_PIN") === "sandbox";
        const r = await payApi("create", { pin: env("PAY_PIN"), amount: plan.price, invoice_id: id, description: "اشتراک " + plan.name, callback_method: "GET",
            callback: relay ? relay + "/api/pay/callback/" + env("PAY_APP", "bourse") + "/" + id : site + "/api/pay/back?o=" + id }, site);
        if (!(r.status === "success" && /^[\w-]+$/.test(r.transid || ""))) return json({ error: "درگاه پرداخت خطا داد (کد " + r.code + ")" }, 502);
        await dbSet("ord:" + id, { id, uid, planId: plan.id, name: plan.name, days: plan.days, uses: plan.uses, amount: plan.price, transid: r.transid }, "EX", 2592000);
        await redis("SET", "pend:" + uid, id, "EX", 86400);
        return json({ url: relay ? relay + "/api/pay/class-go/" + r.transid + (test ? "?s=1" : "") : AP + "/startpay/" + (test ? "sandbox/" : "") + r.transid });
    }
    const pending = await redis("GET", "pend:" + uid);
    if (pending && (await settle(pending, site).catch(() => false))) await redis("DEL", "pend:" + uid);
    const sub = await dbGet("sub:" + uid), on = active(sub);
    return json({ active: on, name: on ? sub.name : "", until: on ? sub.until : 0, left: on ? Math.max(0, Number(await redis("GET", "cr:" + uid)) || 0) : 0,
        used: Number(await redis("GET", "use:" + uid + ":" + tehranDay())) || 0, limit: FREE_DAILY(), plans: PLANS });
}

async function handleRequest(request) {
    const u = new URL(request.url), billingPath = ["/api/me", "/api/buy", "/api/pay/back"].includes(u.pathname);
    if (!billingPath && !METERED.includes(u.pathname)) return route(request);
    if (!paidOn()) return billingPath ? json({ error: "اشتراک فعال نیست" }, 404) : route(request);
    try {
        if (billingPath) return await billing(request, u);
        const uid = await userOf(request);
        if (!uid) return json({ error: "این بخش فقط داخل ایتا در دسترس است" }, 401);
        const ticket = await reserve(uid, u.pathname + "?" + ["id", "k", "a"].map((k) => u.searchParams.get(k) || "").join("|"));
        if (!ticket) return json({ error: "سهمیه‌ی شما تمام شده است" }, 402);
        const res = await route(request);
        if (res.ok) await ticket.done(); else await ticket.undo(); // درخواست ناموفق از سهمیه کم نمی‌شود
        res.headers.set("cache-control", "no-store"); // پاسخ سهمیه‌دار نباید در CDN بماند
        return res;
    } catch (e) {
        return json({ error: String((e && e.message) || e) }, 502);
    }
}

async function route(request) {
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
                : t === "gold" ? m.rows.filter((r) => r.vol && r.fund && r.n.includes("طلا") && !r.n.includes("نقره"))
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
            const o = { at: m.at, up: 0, down: 0, flat: 0, qbuy: 0, qsell: 0, val: 0, flow: 0, qbv: 0, qsv: 0, above: 0, below: 0, dem: 0, sup: 0, bv: 0, bc: 0, sv: 0, sc: 0 }, sec = {};
            for (const r of m.rows) {
                if (!r.vol || r.fund) continue;
                const p = pct(r.last, r.prev), v = N(r.val) || 0;
                o[p > 0 ? "up" : p < 0 ? "down" : "flat"]++;
                const x = r.x;
                if (FILTERS.qbuy(x)) { o.qbuy++; o.qbv += N(x.qd1) * N(x.pd1); }
                if (FILTERS.qsell(x)) { o.qsell++; o.qsv += N(x.qo1) * N(x.po1); }
                if (N(x.pl) > N(x.pc)) o.above++; else if (N(x.pl) < N(x.pc)) o.below++;
                for (let i = 1; i <= 5; i++) { o.dem += N(x["qd" + i] || 0) * N(x["pd" + i] || 0); o.sup += N(x["qo" + i] || 0) * N(x["po" + i] || 0); }
                o.bv += N(x.Buy_I_Volume || 0); o.bc += N(x.Buy_CountI || 0); o.sv += N(x.Sell_I_Volume || 0); o.sc += N(x.Sell_CountI || 0);
                o.val += v;
                o.flow += (N(r.x.Buy_I_Volume || 0) - N(r.x.Sell_I_Volume || 0)) * N(r.x.pc || 0);
                const g = sec[r.sec] || (sec[r.sec] = { name: r.sec, val: 0, sum: 0 });
                g.val += v; g.sum += p * v;
            }
            const stocks = m.rows.filter((r) => r.vol && !r.fund);
            o.avg = stocks.reduce((a, r) => a + pct(r.last, r.prev), 0) / (stocks.length || 1);
            o.cnt = stocks.reduce((a, r) => a + (N(r.x.tno) || 0), 0);
            o.vol = stocks.reduce((a, r) => a + (N(r.val) && N(r.vol) || 0), 0);
            // بزرگ‌ترین صف‌ها بر اساس ارزش صف
            const queue = (f, qty, price) => stocks.filter((r) => FILTERS[f](r.x)).sort((a, b) => N(b.x[qty]) * N(b.x[price]) - N(a.x[qty]) * N(a.x[price])).slice(0, 6).map((r) => ({ id: r.id, s: r.s }));
            o.qbtop = queue("qbuy", "qd1", "pd1");
            o.qstop = queue("qsell", "qo1", "po1");
            // گروه‌بندی صندوق‌ها از روی نام
            const kind = (r) => !r.fund ? "سهام" : r.n.includes("نقره") ? "صندوق نقره" : r.n.includes("طلا") ? "صندوق طلا" : r.n.includes("اهرم") ? "صندوق اهرمی" : "سایر صندوق‌ها";
            const groups = {}, gold = [];
            for (const r of m.rows) {
                if (!r.vol) continue;
                const k = kind(r), g = groups[k] || (groups[k] = { name: k, n: 0, vol: 0, val: 0 });
                g.n++; g.vol += N(r.vol) || 0; g.val += N(r.val) || 0;
                if (k === "صندوق طلا") gold.push(r);
            }
            o.groups = Object.values(groups).sort((a, b) => b.val - a.val);
            o.gold = gold.sort((a, b) => b.val - a.val).slice(0, 10).map((r) => ({ ...brief(r), lo: N(r.x.pmin), hi: N(r.x.pmax) }));
            o.top = stocks.sort((a, b) => b.val - a.val).slice(0, 10).map(brief);
            o.sectors = Object.values(sec).filter((g) => g.name && g.val).sort((a, b) => b.val - a.val).slice(0, 18).map((g) => ({ name: g.name, val: g.val, p: g.sum / g.val }));
            o.dist = [0, 0, 0, 0, 0, 0, 0];
            for (const r of stocks) { const p = pct(r.last, r.prev); o.dist[p < -4 ? 0 : p < -2 ? 1 : p < -0.5 ? 2 : p <= 0.5 ? 3 : p <= 2 ? 4 : p <= 4 ? 5 : 6]++; }
            o.map = o.sectors.slice(0, 12).map((g) => ({ name: g.name, val: g.val, items: stocks.filter((r) => r.sec === g.name).slice(0, 8).map((r) => ({ id: r.id, s: r.s, val: N(r.val), p: pct(r.last, r.prev) })) }));
            return json(o);
        }
        if (u.pathname === "/api/radar") {
            const m = await market("main"), ids = q("ids") ? new Set(q("ids").split(",")) : null;
            const rows = m.rows.filter((r) => r.vol && !r.fund && (!ids || ids.has(r.id))).sort((a, b) => b.val - a.val);
            const events = ["qbuy", "qsell", "volume", "power", "spower", "bigbuy", "demand", "rebound", "turn"]
                .map((k) => ({ k, rows: rows.filter((r) => FILTERS[k](r.x)).slice(0, 10).map((r) => ({ id: r.id, s: r.s })) }))
                .filter((e) => e.rows.length);
            return json({ at: m.at, events });
        }
        if (u.pathname === "/api/crypto") {
            const c = await crypto100();
            return json({ at: c.at, rows: c.rows });
        }
        if (u.pathname === "/api/usdt") return json(await usdt());
        if (u.pathname === "/api/cglobal") return json(await cryptoGlobal());
        if (u.pathname === "/api/tops") {
            const m = await market("main"), ids = q("ids") ? new Set(q("ids").split(",")) : null;
            const stocks = m.rows.filter((r) => r.vol && !r.fund && (!ids || ids.has(r.id)));
            const top = (list, by) => list.map((r) => [by(r), r]).sort((a, b) => b[0] - a[0]).slice(0, 5);
            const line = ([, r], qty) => ({ id: r.id, s: r.s, last: r.last, p: pct(r.last, r.prev), close: N(r.x.pc), cp: pct(N(r.x.pc), r.prev), q: qty ? N(r.x[qty]) : N(r.vol) });
            const table = (k, list, by, qty) => ({ k, rows: top(list, by).map((t) => line(t, qty)) });
            const change = (r) => pct(r.last, r.prev);
            return json({ at: m.at, tables: [
                table("qb", stocks.filter((r) => FILTERS.qbuy(r.x)), (r) => N(r.x.qd1) * N(r.x.pd1), "qd1"),
                table("qs", stocks.filter((r) => FILTERS.qsell(r.x)), (r) => N(r.x.qo1) * N(r.x.po1), "qo1"),
                table("vol", stocks, (r) => N(r.vol)),
                table("up", stocks.filter((r) => change(r) > 0), change),
                table("down", stocks.filter((r) => change(r) < 0), (r) => -change(r)),
            ] });
        }
        if (u.pathname === "/api/expiry") {
            const m = await market("option");
            return json({ at: m.at, days: expiries(m.rows) });
        }
        if (u.pathname === "/api/trades") {
            const f = await find(q("id"));
            return f.r ? json(await trades(f.r)) : json({ error: "not_found" }, 404);
        }
        if (u.pathname === "/api/intraday" || u.pathname === "/api/holders") {
            const f = await find(q("id"));
            if (!f.r) return json({ error: "not_found" }, 404);
            const name = encodeURIComponent(f.r.x.l18);
            if (u.pathname === "/api/holders") return json({ rows: await cached("h" + f.r.id, 43200000, async () => (await get(url("Shareholder.php?l18=" + name))).map((x) => ({ n: x.name, v: Number(x.volume), pc: Number(x.percent), c: Number(x.change) || 0 }))) });
            return json({ v: await cached("i" + f.r.id, ttl("main"), async () => (await get(url("Candlestick.php?type=1&l18=" + name))).slice().sort((a, b) => String(a.time).localeCompare(String(b.time))).map((x) => [x.open, x.high, x.low, x.close, x.volume].map(Number))) });
        }
        if (u.pathname === "/api/codal") {
            const f = await find(q("id"));
            if (!f.r) return json({ error: "not_found" }, 404);
            const data = await cached("c" + f.r.id, 21600000, async () => {
                const res = await brs("https://api.brsapi.ir/Codal/v2/Announcement.php?key=" + KEY + "&l18=" + encodeURIComponent(f.r.x.l18), { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } });
                const d = await res.json();
                if (!d.successful) throw new Error(d.status === "rate_limit" ? "سهمیه‌ی امروز کدال تمام شده است" : "کدال: " + (d.status || res.status));
                const safe = (l) => String(l || "").startsWith("https://codal.ir/") ? l : "";
                return { rows: (d.data || []).slice(0, 10).map((a) => ({ t: a.title, d: a.date_publish || a.date_send, link: safe(a.link), pdf: safe(a.link_pdf), excel: safe(a.link_excel) })) };
            });
            const res = json(data);
            // کش CDN ورسل تا سهمیه‌ی روزانه‌ی کدال کمتر مصرف شود
            res.headers.set("cache-control", "public, max-age=0, s-maxage=21600");
            return res;
        }
        if (u.pathname === "/api/ime") {
            return Object.hasOwn(IME, q("k")) ? json(await ime(q("k"))) : json({ error: "not_found" }, 404);
        }
        if (u.pathname === "/api/ai") {
            const query = await aiQuery(q("k"), q("a"));
            if (!query) return json({ error: "not_found" }, 404);
            const res = json(await cached("ai" + query, 3600000, () => exaDeep(query)));
            res.headers.set("cache-control", "public, max-age=0, s-maxage=3600");
            return res;
        }
        if (u.pathname === "/api/report") return json(await report());
        if (u.pathname === "/api/index") return json(await indexes());
        if (u.pathname === "/api/extra") {
            const f = await find(q("id"));
            return f.r ? json(await extra(f.r)) : json({ error: "not_found" }, 404);
        }
        if (u.pathname === "/api/commodity") return json(await commodity());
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
    const link = String(env("APP_LINK"));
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
:root{--bg:#f3f5f9;--pn:#fff;--ink:#111a2e;--mut:#6b768c;--ln:#e4e8f0;--up:#0a8f63;--dn:#d63a4a;--ac:#0b7f78;--on:#fff}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#060d14;--pn:#111b24;--ink:#e9f4f5;--mut:#8aa0aa;--ln:#1f313d;--up:#35c995;--dn:#ff6b5e;--ac:#16d3c6;--on:#04211f;color-scheme:dark}}
:root[data-theme=dark]{--bg:#060d14;--pn:#111b24;--ink:#e9f4f5;--mut:#8aa0aa;--ln:#1f313d;--up:#35c995;--dn:#ff6b5e;--ac:#16d3c6;--on:#04211f;color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0 auto;max-width:640px;background:var(--bg);color:var(--ink);font:14px/1.8 Vazirmatn,Tahoma,sans-serif;padding:var(--tg-safe-area-inset-top,0px) 12px calc(80px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));padding-top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px));min-height:var(--tg-viewport-stable-height,100dvh)}
header{padding:14px 2px;display:flex;justify-content:space-between;align-items:center}header b{font-size:20px;font-weight:900}
input,button{font:inherit;color:inherit;border:1px solid var(--ln);background:var(--pn);border-radius:12px;padding:8px 14px}
input{width:100%;min-width:0}button{cursor:pointer}button.on{background:var(--ac);border-color:var(--ac);color:var(--on)}
.bar{display:flex;gap:6px;overflow-x:auto;margin-top:8px;scrollbar-width:none}.bar button{white-space:nowrap;border-radius:20px;padding:5px 13px}
.card{background:var(--pn);border:1px solid var(--ln);border-radius:16px;padding:12px 14px;margin-top:10px}
.hero{background:linear-gradient(135deg,#062b33,#0b6f70);color:#fff;border:0}.hero .mut{color:#cdd6ff}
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
.stats{display:grid;grid-template-columns:1fr 1fr;padding:0}.stats div{text-align:center;padding:10px;border-bottom:1px solid var(--ln)}.stats b{display:block;font-size:20px}
.gauge{text-align:center}.gauge svg{width:160px;height:90px}
.tag{font-size:12px;padding:4px 12px;margin:6px 0 0 6px;border-radius:20px;color:var(--ac)}
.line{display:flex;justify-content:space-between;border-bottom:1px solid var(--ln);padding:4px 0}
summary{cursor:pointer;font-weight:700}
.map{position:relative;height:560px;margin-top:8px;direction:ltr}.map button{position:absolute;border:1px solid var(--pn);border-radius:4px;padding:0;overflow:hidden;color:#fff;font-size:10px;line-height:1.4;direction:rtl}
.map .h{background:var(--ink);color:var(--pn)}
.hist{display:flex;align-items:flex-end;gap:6px;height:140px;text-align:center;font-size:10px;direction:ltr}.hist div{flex:1}.hist i{display:block;border-radius:5px 5px 0 0}
nav{background:var(--pn);border:1px solid var(--ln);box-shadow:0 8px 24px #0005}nav button{color:var(--mut)}nav button.on{background:var(--ac);color:var(--on)}
.act button{background:linear-gradient(135deg,#0b6f70,#0e8f88)}.act button.wide{background:linear-gradient(135deg,#123c55,#0b6f70)}
.pbar{height:5px;border-radius:3px;background:var(--ln);margin:2px 0 4px}.pbar i{display:block;height:5px;border-radius:3px;background:var(--ac)}
#chart svg{height:190px}
.two{display:flex;gap:10px;align-items:center;margin-top:6px;font-size:12px}.two>div{flex:1;text-align:center}
.hide .n{filter:blur(6px)}textarea{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--ln);border-radius:12px;width:100%;min-height:70px;padding:8px}
#clock{text-align:center;font-size:12px;border-radius:10px;padding:3px;color:#fff;background:var(--mut)}#clock.open{background:#0a7d58}
.vs{display:flex;align-items:center;gap:6px;direction:ltr}.vs div{flex:1;height:12px;border-radius:6px;background:var(--ln);overflow:hidden;display:flex}.vs div:first-child{justify-content:flex-end}.vs i{display:block}
.range{position:relative;height:8px;background:var(--ln);border-radius:4px;margin:14px 0 4px;direction:ltr}.range i{position:absolute;height:8px;background:var(--ac);border-radius:4px}.range b{position:absolute;top:-5px;width:4px;height:18px;margin-left:-2px;background:var(--ink)}
.ends{display:flex;justify-content:space-between;direction:ltr;font-size:12px}
.tape,.gold{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}.tape{margin-top:8px}.tape button{white-space:nowrap;border-radius:20px;padding:4px 12px;font-size:12px}
.hero .meter{height:10px;border-radius:6px;background:#ffffff33}.hero .up{color:#6ff0bd}.hero .dn{color:#ffa198}
.meter .u{background:#22b07d}.meter .f{background:#9aa5b8}.meter .d{background:#e5534b}
.head{display:flex;justify-content:space-between;align-items:center;gap:8px}.counts{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.tiles>div{background:#ffffff1a;border-radius:12px;padding:8px 10px;font-size:12px}.tiles b{display:block;font-size:15px}
.goldbox{background:linear-gradient(135deg,#8a6208,#b8860b 55%,#7a5617);border:0;color:#fff}.gold{margin-top:8px}
.gold button{flex:0 0 132px;text-align:right;background:#ffffff1f;border-color:#ffffff33;color:#fff}.gold .n{color:#fff}.gold small{color:#ffffffd9}.gold .range{margin:8px 0 2px;height:5px;background:#ffffff40}.gold .range b{background:#fff;height:13px;top:-4px}
.ring{position:relative;width:150px;margin:8px auto}.ring .donut{margin:0}.ring b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:20px}
.queues{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}.queues>div>div{border-radius:14px;padding:8px;text-align:center}.queues b{display:block;font-size:22px}
.queues .qb{background:color-mix(in srgb,var(--up) 12%,transparent)}.queues .qs{background:color-mix(in srgb,var(--dn) 12%,transparent)}.queues button{display:block;width:100%;margin:6px 0 0}
.quote{background:color-mix(in srgb,var(--mut) 10%,var(--pn))}.quote.up,.quote.dn{color:var(--ink);border-color:currentColor}
.quote.up{background:color-mix(in srgb,var(--up) 14%,var(--pn));border-color:var(--up)}.quote.dn{background:color-mix(in srgb,var(--dn) 14%,var(--pn));border-color:var(--dn)}
.quote .tiles>div{background:var(--pn)}
#page[data-t=p] [data-p]:not([data-p=p]),#page[data-t=c] [data-p]:not([data-p=c]),#page[data-t=a] [data-p]:not([data-p=a]),#page[data-t=m] [data-p]:not([data-p=m]){display:none}
.prices{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center}.prices b{display:block}.prices .n{font-size:13px}
.ob{display:grid;grid-template-columns:1fr 1fr;gap:3px 6px;margin-top:8px;font-size:12px}.ob>div{display:flex;justify-content:space-between;align-items:center;gap:4px;padding:5px 8px;border-radius:8px}.ob .h{color:var(--mut);padding-block:0;font-size:11px}.ob .b{--c:var(--up);--to:right}.ob .s{--c:var(--dn);--to:left}.ob .b:not(.h),.ob .s:not(.h){background:linear-gradient(to var(--to),color-mix(in srgb,var(--c) 18%,transparent) var(--w),transparent var(--w))}.ob .price{color:var(--c);font-weight:800}.trio{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px;text-align:center}.trio>div{background:var(--bg);border-radius:12px;padding:8px 4px}.trio b{display:block;font-size:12px}
.top table{margin-top:8px}.top td{padding:6px 2px}.top tr{cursor:pointer}
nav{gap:2px}nav button{font-size:12px;min-width:0;white-space:nowrap}
.fav{width:40px;height:40px;padding:0;color:var(--ac);font-size:18px}

#xover .grid{gap:0 8px}#xover .gauge svg{width:100%;max-width:150px}
#xlist .row{cursor:pointer}
#crypto.one>:not(#xlist):not(p),#crypto.one>.bar,#crypto.one>.head{display:none}
.pat{align-items:center}
#pay{position:fixed;inset:0;z-index:60;background:#0009;display:flex;align-items:flex-end;justify-content:center}#pay .sheet{background:var(--pn);width:100%;max-width:560px;max-height:85vh;overflow:auto;border-radius:20px 20px 0 0;padding:20px;display:grid;gap:10px}#pay .sheet button{border:1px solid var(--ln);border-radius:14px;padding:12px;background:var(--bg)}#pay .sheet .buy{font-weight:800;border-color:var(--ac)}
.aicard{border:1.5px solid transparent;background:linear-gradient(var(--pn),var(--pn)) padding-box,linear-gradient(120deg,#d946ef,#6366f1 50%,#22d3ee) border-box}.aitop{display:flex;align-items:center;gap:10px}.aitop b{display:block;font-size:15px}.aitop small{color:var(--mut)}.aiorb{display:grid;place-items:center;width:42px;height:42px;flex:none;border-radius:14px;font-size:22px;color:#fff;background:linear-gradient(135deg,#d946ef,#6366f1 55%,#22d3ee)}.aitags{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}.aitags span{font-size:11px;border-radius:20px;padding:4px 10px;background:color-mix(in srgb,#6366f1 14%,transparent)}.aicard .aibtn{width:100%;border:0;border-radius:14px;padding:12px;font-weight:800;color:#fff;background:linear-gradient(120deg,#d946ef,#6366f1 50%,#0ea5e9)}.aihint{display:block;text-align:center;margin-top:8px;color:var(--mut)}.aiwait{display:grid;gap:8px;margin-top:14px}.aiwait i{height:12px;border-radius:8px;background:linear-gradient(90deg,var(--ln),color-mix(in srgb,#6366f1 45%,transparent),var(--ln));background-size:200% 100%;animation:aish 1.4s linear infinite}.aiwait i:nth-child(2){width:85%}.aiwait i:nth-child(3){width:92%}.aiwait i:nth-child(4){width:60%}@keyframes aish{to{background-position:-200% 0}}@media (prefers-reduced-motion:reduce){.aiwait i{animation:none}}
.ailead{background:color-mix(in srgb,var(--ac) 12%,transparent);border-radius:12px;padding:10px 12px;line-height:1.9;font-weight:700}.aih{display:flex;align-items:center;gap:8px;margin:16px 0 8px;font-size:14px}.aih:before{content:'';width:4px;height:16px;border-radius:4px;background:var(--ac)}.ailist{list-style:none;margin:0;padding:0;display:grid;gap:8px}.ailist li{background:var(--bg);border-radius:12px;padding:8px 12px;line-height:1.9;font-size:13px}.aip{line-height:1.9;font-size:13px}.ailead em,.ailist em,.aip em{font-style:normal;font-weight:800;color:var(--ac)}.ainote{display:block;margin-top:12px;color:var(--mut)}
.seg{display:flex;gap:4px;background:var(--bg);border-radius:14px;padding:4px;margin:10px 0}.seg button{flex:1;border:0;background:transparent;border-radius:11px;padding:6px 2px;font-size:11px;font-weight:700;color:var(--mut)}.seg i{display:block;font-style:normal;font-size:20px}.seg button[aria-pressed=true]{background:var(--ac);color:#fff}
.wm{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}.wm>div{background:var(--bg);border-radius:14px;padding:10px;border-top:3px solid var(--ln);color:inherit}.wm>div.up{border-top-color:var(--up)}.wm>div.dn{border-top-color:var(--dn)}.wm>div>small{display:block;color:var(--mut)}.wm b{display:block;font-size:18px;text-align:right;margin:2px 0 4px}.wm>div:last-child:nth-child(odd){grid-column:1/-1}
.cob>div{display:flex;justify-content:space-between;padding:2px 8px;font-size:12px;background:linear-gradient(to right,color-mix(in srgb,var(--c) 18%,transparent) var(--w),transparent var(--w))}.cob .s{--c:var(--dn)}.cob .b{--c:var(--up)}.cob .n+.n{color:var(--c)}.cob .mid{justify-content:center;font-size:16px;font-weight:900;padding:6px}
.chg{display:inline-block;min-width:72px;text-align:center;border-radius:8px;padding:1px 8px;font-size:12px;background:color-mix(in srgb,var(--mut) 14%,transparent)}.chg.up{background:color-mix(in srgb,var(--up) 16%,transparent)}.chg.dn{background:color-mix(in srgb,var(--dn) 16%,transparent)}
.ratio{display:flex;gap:4px;margin-top:8px;font-size:12px;font-weight:800}.ratio div{min-width:52px;padding:2px 10px;border-radius:6px;white-space:nowrap}.ratio .b{background:color-mix(in srgb,var(--up) 24%,transparent)}.ratio .s{background:color-mix(in srgb,var(--dn) 24%,transparent);text-align:left}#chart svg.mini{width:48px;height:44px;float:right;margin-left:10px}
</style></head><body>
<header><b id="hello">دیده‌بان بورس</b><span><small id="at"></small> <button class="tag" id="gear" aria-label="تنظیمات">⚙️</button></span></header>
<div id="clock"></div><div id="alerts"></div>
<div class="card" id="settings" hidden><b>تنظیمات</b>
<div class="line"><label for="stheme">ظاهر</label><select id="stheme" style="width:50%"><option value="auto">خودکار</option><option value="light">روشن</option><option value="dark">تیره</option></select></div>
<div class="line"><label for="sstart">صفحه‌ی شروع</label><select id="sstart" style="width:50%"><option value="market">خانه</option><option value="symbols">نمادها</option><option value="folio">دارایی من</option><option value="crypto">کریپتو</option></select></div></div>
<div class="card" id="notify" hidden>برای دریافت پیام‌های برنامه، اجازه‌ی ارسال پیام بدهید. <button id="allow">فعال‌سازی</button></div>
<main id="market">در حال دریافت بازار…</main>
<main id="symbols" hidden>
<input id="q" type="search" placeholder="جستجوی نماد یا شرکت" aria-label="جستجوی نماد">
<div class="bar" id="types"></div><div class="bar" id="filters"></div><div class="bar" id="sorts"></div>
<div id="list"></div></main>
<main id="folio" hidden><div class="bar" id="fmode"></div><button class="tag" id="eye">👁 نمایش یا مخفی‌کردن مبالغ</button><div id="fbody"></div></main>
<main id="radar" hidden><div class="bar" id="rmode"></div><div id="events"></div><div id="tops"></div></main>
<main id="report" hidden></main>
<main id="ime" hidden><div class="bar" id="imek"></div><input id="imeq" type="search" placeholder="جستجو در بورس کالا" aria-label="جستجو در بورس کالا"><div id="imelist"></div></main>
<main id="compare" hidden><input id="cq" type="search" placeholder="نماد را بنویسید تا با هم‌صنعت‌ها مقایسه شود"><select id="csec" aria-label="صنعت"></select>
<p class="mut">امتیاز تابلو از تغییر قیمت، قدرت خریدار، حجم و P/E امروز ساخته می‌شود و پیشنهاد خرید نیست.</p><div class="card scroll" id="ctable"></div></main>
<main id="crypto" hidden><input id="xq" type="search" placeholder="جستجوی ارز (مثلاً BTC)" aria-label="جستجوی ارز دیجیتال">
<div class="bar" id="xunit"></div><div class="bar" id="xmode"></div>
<div class="head"><span></span><button class="tag" id="xref">↻ به‌روزرسانی</button></div>
<div id="xover"></div>
<div class="card head"><span>نرخ تتر <small id="xsrc"></small></span><b id="xrate">…</b></div>
<div id="xlist">در حال دریافت…</div><p><small>قیمت ارزها و آمار بازار: CoinLore؛ نرخ تتر: نوبیتکس</small></p></main>
<main id="page" hidden><button id="back">بازگشت</button> <button id="star"></button> <button id="share">اشتراک‌گذاری</button><div class="bar" id="ptabs"></div><div id="info"></div><div id="extra" data-p="p"></div><div id="aisym" data-p="a"></div><div class="card" id="trades" data-p="p" hidden></div><div class="card" id="holders" data-p="p" hidden></div><div class="card" id="codal" data-p="p" hidden></div><div class="card" id="today" data-p="c"></div><div class="card" id="chart" data-p="c"></div><div class="card" id="peers" data-p="p"></div><div id="my" data-p="m"></div></main>
<p><small>داده‌ها با تأخیر دریافت می‌شوند و این برنامه توصیه‌ی خرید یا فروش نیست.</small></p>
<nav id="nav"></nav>
<script>
var E=window.Eitaa&&window.Eitaa.WebApp,APP='__APP_LINK__';if(E&&(E.version==='0.0'||!E.initData))E=null;
function theme(){var m='auto';try{m=JSON.parse(localStorage.getItem('theme'))||'auto'}catch(e){}var v=m==='auto'?(E?E.colorScheme:''):m,el=document.documentElement;if(v)el.dataset.theme=v;else delete el.dataset.theme;if(!E)return;var c=v==='dark'?'#060d14':'#f3f5f9';try{E.setHeaderColor(c);E.setBackgroundColor(c)}catch(e){}}
if(E){try{E.ready();E.expand();E.onEvent('themeChanged',theme)}catch(e){}}
var tab='market',t='stock',sort='val',flt='',sec='',cur='',seq=0,timer;
function $(i){return document.getElementById(i)}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function num(x){return '<span class="n">'+Math.round(Number(x||0)).toLocaleString('fa-IR')+'</span>'}
function money(x){var a=Math.abs(x);return a>=1e10?num(x/1e10)+' میلیارد تومان':num(x/1e7)+' میلیون تومان'}
function cls(p){return p>0?'up':p<0?'dn':''}
function per(p){return '<span class="n '+cls(p)+'">'+(p>0?'+':'')+p.toFixed(2)+'%</span>'}
function get(k,d){try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
var _f=window.fetch;window.fetch=function(u,o){var mine=typeof u==='string'&&u.indexOf('/api/')===0;if(mine&&E){o=o||{};o.headers=Object.assign({},o.headers||{},{'x-init':E.initData})}return _f.call(window,u,o).then(function(r){if(mine&&r.status===402)plans();return r})};
function plans(){var box=$('pay');if(!box){box=document.createElement('div');box.id='pay';document.body.appendChild(box)}
box.hidden=false;box.innerHTML='<div class="sheet">در حال دریافت…</div>';box.onclick=function(e){if(e.target===box||e.target.id==='px')box.hidden=true};
var close='<button id="px">بستن</button>',show=function(h){box.innerHTML='<div class="sheet">'+h+close+'</div>'};
getj('/api/me').then(function(d){show('<b>⭐ '+(d.active?'اشتراک '+d.name+' تا '+new Date(d.until).toLocaleDateString('fa-IR'):'نسخه‌ی رایگان')+'</b><p>'+(d.active?'باقی‌مانده: '+num(d.left):'امروز '+num(d.used)+' از '+num(d.limit)+' استفاده‌ی رایگان')+'</p><small>سهمیه برای تحلیل هوش مصنوعی، نمودارها، بورس کالا، کدال، سهامداران و ریزمعاملات است. فهرست‌ها و اطلاعات اولیه رایگان‌اند.</small>'+d.plans.map(function(p){return '<button class="buy" data-plan="'+p.id+'">'+p.name+' | '+num(p.uses)+' استفاده | '+num(p.price)+' تومان / '+num(p.days)+' روز</button>'}).join(''));
[].forEach.call(box.querySelectorAll('.buy'),function(b){b.onclick=function(){b.disabled=true;fetch('/api/buy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({plan:b.getAttribute('data-plan')})}).then(function(r){return r.json()}).then(function(j){if(!j.url)throw new Error(j.error||'خطا');
show('<p>بعد از پرداخت به برنامک برگردید.</p><button class="buy" id="gw">رفتن به درگاه پرداخت</button><button class="buy" id="ck">پرداخت کردم، بررسی کن</button>');$('gw').onclick=function(){try{E.openLink(j.url)}catch(e){window.open(j.url,'_blank')}};$('ck').onclick=plans}).catch(function(e){show('<p>'+esc(e.message)+'</p>')})}})}).catch(function(e){show('<p>'+esc(e.message)+'</p>')})}
function getj(u){return fetch(u).then(function(r){return r.json()}).then(function(d){if(d.error)throw new Error(d.error);return d})}
function fail(id){return function(e){$(id).textContent='داده دریافت نشد: '+e.message}}
function stamp(a){$('at').textContent='دریافت: '+new Date(a).toLocaleTimeString('fa-IR')}
function row(r,extra){return '<div class="card row" data-id="'+esc(r.id)+'"><div class="who"><span class="sym">'+esc(r.s)+'</span><small>'+esc(r.n)+'</small></div><div class="e"><b>'+num(r.last)+'</b> '+per(r.p)+'<br><small>'+(extra||money(r.val))+'</small></div></div>'}
function chips(id,items,val,set){var b=$(id),x=b.scrollLeft;b.innerHTML='';items.forEach(function(i){var e=document.createElement('button');e.textContent=i[1];if(i[0]===val)e.className='on';e.onclick=function(){set(i[0])};b.appendChild(e)});b.scrollLeft=x}
function pick(f){return function(v){f(v);draw();load()}}
var FL={qbuy:['صف خرید','بهترین تقاضا روی سقف مجاز است و عرضه‌ای مقابل آن نیست.',1],qsell:['صف فروش','بهترین عرضه روی کف مجاز است و تقاضایی مقابل آن نیست.',-1],nearq:['نزدیک صف خرید','آخرین قیمت حداکثر یک درصد با سقف فاصله دارد.',1],power:['خریدار قوی','سرانه‌ی خرید حقیقی دست‌کم دو برابر سرانه‌ی فروش است.',1],spower:['فروشنده قوی','سرانه‌ی فروش حقیقی دست‌کم دو برابر سرانه‌ی خرید است.',-1],bigbuy:['سرانه خرید بالا','هر خریدار حقیقی به‌طور میانگین بیش از ۵۰۰ میلیون تومان خریده است.',1],money:['ورود پول حقیقی','حجم خرید حقیقی‌ها از فروش آن‌ها بیشتر است.',1],outmoney:['خروج پول حقیقی','حجم فروش حقیقی‌ها از خرید آن‌ها بیشتر است.',-1],demand:['تقاضای سنگین','حجم پنج ردیف خرید دست‌کم سه برابر فروش است.',1],volume:['حجم بالا','حجم امروز دست‌کم سه برابر حجم مبناست.',0],turn:['آخرین مثبت، پایانی منفی','قیمت آخر مثبت و پایانی هنوز منفی است.',1],gap:['آخرین بالای پایانی','درصد آخرین قیمت بیش از دو واحد از پایانی بالاتر است.',1],rebound:['برگشت از کف','قیمت نزدیک کف مجاز رفته و اکنون مثبت است.',1],value:['P/E پایین','نسبت قیمت به سود کمتر از ۶ است.',0]};
var rmode='all',peersFor='';
function gauge(v,label){var a=Math.PI*(1-Math.max(0,Math.min(1,v)));return '<div class="gauge"><svg viewBox="0 0 160 90"><path d="M15 80A65 65 0 0 1 80 15" fill="none" stroke="var(--dn)" stroke-width="16"/><path d="M80 15A65 65 0 0 1 145 80" fill="none" stroke="var(--up)" stroke-width="16"/><line x1="80" y1="80" x2="'+(80+55*Math.cos(a))+'" y2="'+(80-55*Math.sin(a))+'" stroke="var(--ink)" stroke-width="3"/><circle cx="80" cy="80" r="5" fill="var(--ink)"/></svg><div>'+label+'</div></div>'}
function stat(v,label,c,sub){return '<div><b class="'+c+'">'+v+'</b>'+label+(sub?'<br><small>'+sub+'</small>':'')+'</div>'}
function radar(){chips('rmode',[['all','کل بازار'],['mine','نمادهای من']],rmode,function(v){rmode=v;radar()});
var w=get('w',[]);if(rmode==='mine'&&!w.length){$('tops').innerHTML='';$('events').innerHTML='<div class="card">دیده‌بان خالی است.</div>';return}
var m=rmode;tops(m,w);getj('/api/radar'+(m==='mine'?'?ids='+w.join(','):'')).then(function(d){if(m!==rmode)return;stamp(d.at);
$('events').innerHTML=d.events.map(function(e){var f=FL[e.k];return '<div class="card"><b class="'+cls(f[2])+'">'+f[0]+'</b> <small>در این نمادها دیده می‌شود:</small><div>'+e.rows.map(function(r){return '<button class="tag" data-id="'+esc(r.id)+'">'+esc(r.s)+'</button>'}).join('')+'</div></div>'}).join('')||'<div class="card">اکنون موردی نیست.</div>'}).catch(fail('events'))}
var TOPS={qb:'بیشترین ارزش صف خرید',qs:'بیشترین ارزش صف فروش',vol:'بیشترین حجم معاملات',up:'بیشترین درصد افزایش',down:'بیشترین درصد کاهش'},opened={qb:1};
function tops(m,w){getj('/api/tops'+(m==='mine'?'?ids='+w.join(','):'')).then(function(d){if(m!==rmode)return;
$('tops').innerHTML=d.tables.map(function(t){var qt=t.k==='qb'?'حجم تقاضا':t.k==='qs'?'حجم عرضه':'حجم';
return '<details class="card top" data-k="'+t.k+'"'+(opened[t.k]?' open':'')+'><summary>'+TOPS[t.k]+'</summary>'+(t.rows.length?'<table><tr><th>نماد</th><th>'+qt+'</th><th>آخرین</th><th>پایانی</th></tr>'+t.rows.map(function(r){return '<tr data-id="'+esc(r.id)+'"><td><b>'+esc(r.s)+'</b></td><td>'+count(r.q)+'</td><td>'+num(r.last)+'<br>'+per(r.p)+'</td><td>'+num(r.close)+'<br>'+per(r.cp)+'</td></tr>'}).join('')+'</table>':'<small>موردی نیست.</small>')+'</details>'}).join('');
[].forEach.call($('tops').children,function(e){e.ontoggle=function(){opened[e.getAttribute('data-k')]=e.open}})}).catch(fail('tops'))}
function draw(){
chips('nav',[['market','خانه'],['symbols','نمادها'],['radar','رصد'],['compare','مقایسه'],['crypto','کریپتو'],['folio','دارایی من']],tab,function(v){go(v)});
chips('types',[['stock','سهام'],['fund','صندوق'],['gold','صندوق طلا'],['option','اختیار'],['bond','اوراق'],['w','دیده‌بان من']],t,pick(function(v){t=v;sec=''}));
var f=[['','همه']].concat(Object.keys(FL).map(function(k){return [k,FL[k][0]]}));
if(sec)f.unshift(['sec','✕ '+sec]);
chips('filters',f,flt,pick(function(v){if(v==='sec')sec='';else flt=v}));
chips('sorts',[['val','بیشترین ارزش'],['up','بیشترین رشد'],['down','بیشترین افت']],sort,pick(function(v){sort=v}))}
function go(v){tab=v;cur='';xsel='';try{E.BackButton.hide()}catch(e){}show(v);draw();load();scrollTo(0,0)}
function show(v){['market','symbols','radar','compare','folio','crypto','ime','report','page'].forEach(function(i){$(i).hidden=i!==v})}
function load(){if(cur)return detail();if(tab==='market')overview();else if(tab==='folio')folio();else if(tab==='compare')compare();else if(tab==='radar')radar();else if(tab==='crypto')crypto();else if(tab==='ime')ime();else if(tab==='report')reportpage();else list()}
// نقشه‌ی درختی: مساحت هر خانه متناسب با ارزش معاملات
function split(a,x,y,w,h,out){if(a.length<2){if(a[0])out.push([a[0],x,y,w,h]);return out}
var sum=a.reduce(function(t,i){return t+i.val},0),i=0,acc=0;while(i<a.length-1&&acc<sum/2)acc+=a[i++].val;var f=sum?acc/sum:.5;
if(w>h){split(a.slice(0,i),x,y,w*f,h,out);split(a.slice(i),x+w*f,y,w*(1-f),h,out)}else{split(a.slice(0,i),x,y,w,h*f,out);split(a.slice(i),x,y+h*f,w,h*(1-f),out)}return out}
function box(x,y,w,h){return 'left:'+x/3.6+'%;top:'+y+'px;width:'+w/3.6+'%;height:'+h+'px'}
function tree(map){return '<div class="map">'+split(map,0,0,360,560,[]).map(function(c){var g=c[0],x=c[1],y=c[2],w=c[3],h=c[4],top=h>40?16:0;
return (top?'<button class="h" data-sec="'+esc(g.name)+'" style="'+box(x,y,w,top)+'">'+esc(g.name)+'</button>':'')+split(g.items,x,y+top,w,h-top,[]).map(function(t){var r=t[0],k=Math.min(1,Math.abs(r.p)/5);
return '<button data-id="'+esc(r.id)+'" title="'+esc(r.s)+'" style="'+box(t[1],t[2],t[3],t[4])+';background:hsl('+(r.p>0?150:355)+','+(Math.abs(r.p)<.3?8:25+k*50)+'%,'+(30+k*8)+'%)">'+(t[3]>30&&t[4]>26?esc(r.s)+'<br><span class="n">'+r.p.toFixed(1)+'</span>':'')+'</button>'}).join('')}).join('')+'</div>'}
function hist(d){var max=Math.max.apply(null,d)||1,l=['<-4','-4,-2','-2,-.5','±.5','.5,2','2,4','>4'];
return '<div class="card"><b>توزیع درصد تغییر نمادها</b><div class="hist">'+d.map(function(v,i){return '<div>'+num(v)+'<i style="height:'+(v/max*90+2)+'px;background:'+(i<3?'var(--dn)':i>3?'var(--up)':'var(--mut)')+';opacity:'+(.45+Math.abs(i-3)*.18)+'"></i><span class="n">'+l[i]+'</span></div>'}).join('')+'</div></div>'}
function peers(id,sec){getj('/api/compare?sec='+encodeURIComponent(sec)).then(function(d){if(id!==cur)return;$('peers').innerHTML='<b>هم‌صنعت‌ها</b><div>'+d.rows.filter(function(r){return r.id!==id}).slice(0,8).map(function(r){return '<button class="tag" data-id="'+esc(r.id)+'">'+esc(r.s)+' '+per(r.p)+'</button>'}).join('')+'</div>'}).catch(function(){})}
function count(x){return x>=1e9?num(x/1e9)+' میلیارد':x>=1e6?num(x/1e6)+' میلیون':num(x)}
function syms(list){return list.map(function(r){return '<button class="tag" data-id="'+esc(r.id)+'">'+esc(r.s)+'</button>'}).join('')||'<small>موردی نیست.</small>'}
function tape(rows){return '<div class="tape">'+rows.map(function(r){return '<button data-id="'+esc(r.id)+'">'+esc(r.s)+' '+per(r.p)+'</button>'}).join('')+'</div>'}
function summary(d){var n=d.up+d.down+d.flat,w=function(v){return v/(n||1)*100},tile=function(v,l){return '<div><b>'+v+'</b>'+l+'</div>'};
return '<div class="card hero"><div class="head"><b>خلاصه‌ی کلی بازار</b><span>'+num(n)+' نماد سهام</span></div><div id="index">'+ixcard()+'</div><div class="meter"><i class="u" style="width:'+w(d.up)+'%"></i><i class="f" style="width:'+w(d.flat)+'%"></i><i class="d" style="width:'+w(d.down)+'%"></i></div>'+
'<div class="counts"><span class="up">● مثبت '+num(d.up)+'</span><span class="dn">● منفی '+num(d.down)+'</span><span>صف خرید '+num(d.qbuy)+'</span><span>صف فروش '+num(d.qsell)+'</span></div><div class="tiles">'+
tile(money(d.val),'ارزش معاملات سهام')+tile(count(d.vol),'حجم معاملات سهام')+tile(num(d.cnt),'تعداد معاملات سهام')+tile(money(d.qbv-d.qsv),'ارزش صف خرید منهای صف فروش')+tile(money(d.flow),'خالص پول حقیقی (تقریبی)')+tile(per(d.avg),'میانگین هم‌وزن (محاسبه‌ی برنامه)')+'</div></div>'}
function goldfunds(rows){if(!rows.length)return'';return '<div class="card goldbox"><b>صندوق‌های طلا</b><div class="gold">'+rows.map(function(r){var span=r.hi-r.lo,at=span>0?Math.max(0,Math.min(100,(r.last-r.lo)/span*100)):50;
return '<button data-id="'+esc(r.id)+'"><b>'+esc(r.s)+'</b><br>'+num(r.last/10)+' تومان<br><span class="n">'+(r.p>0?'▲ ':r.p<0?'▼ ':'')+Math.abs(r.p).toFixed(2)+'%</span><div class="range"><b style="left:'+at+'%"></b></div><small>جایگاه در نوسان امروز</small></button>'}).join('')+'</div></div>'}
function breadth(d){var n=d.up+d.down+d.flat,list=[['مثبت',d.up,'var(--up)'],['بدون تغییر',d.flat,'var(--mut)'],['منفی',d.down,'var(--dn)']],at=0;if(!n)return'';
var parts=list.map(function(x){var from=at;at+=x[1]/n*100;return x[2]+' '+from+'% '+at+'%'});
return '<div class="card"><b>نمای کلی نمادها</b><div class="ring"><div class="donut" style="background:conic-gradient('+parts.join(',')+')"></div><b>'+num(n)+'</b></div>'+list.map(function(x){return '<div class="line"><span><span style="color:'+x[2]+'">●</span> '+x[0]+'</span><span>'+num(x[1])+' (<span class="n">'+(x[1]/n*100).toFixed(0)+'%</span>)</span></div>'}).join('')+'</div>'}
function queues(d){var col=function(c,title,n,val,list){return '<div><div class="'+c+'">'+title+'<b>'+num(n)+'</b><small>'+money(val)+'</small></div>'+syms(list)+'</div>'};
return '<div class="card"><b>صف خرید و فروش</b><div class="queues">'+col('qb','صف خرید',d.qbuy,d.qbv,d.qbtop)+col('qs','صف فروش',d.qsell,d.qsv,d.qstop)+'</div></div>'}
function groups(rows){return '<div class="card"><b>خلاصه‌ی معاملات سهام و صندوق‌ها</b><table><tr><th>گروه</th><th>تعداد نماد</th><th>حجم</th><th>ارزش</th></tr>'+rows.map(function(g){return '<tr><td><b>'+g.name+'</b></td><td>'+num(g.n)+'</td><td>'+count(g.vol)+'</td><td>'+money(g.val)+'</td></tr>'}).join('')+'</table></div>'}
var cm=null,cmAt=0;
var cmTab=0;
function commocard(){if(!cm)return'';var list=cm.groups.filter(function(g){return g.rows.length});if(!list.length)return'';var g=list[cmTab]||list[0],icon={'فلزات گرانبها':'🥇','فلزات اساسی':'🏗️','انرژی':'🛢️'},up=g.rows.filter(function(r){return r.p>0}).length,dn=g.rows.filter(function(r){return r.p<0}).length;
return '<div class="card"><div class="head"><b>🌍 بازار جهانی</b><small>دلار | دریافت '+new Date(cm.at).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'})+'</small></div><div class="seg">'+list.map(function(x){return '<button aria-pressed="'+(x===g)+'" onclick="cmTab='+list.indexOf(x)+';$(\'commod\').innerHTML=commocard()"><i>'+(icon[x.name]||'')+'</i>'+x.name+'</button>'}).join('')+'</div><div class="wm">'+g.rows.map(function(r){return '<div class="'+cls(r.p)+'"><small>'+esc(r.n)+'</small><b class="n">'+r.price.toLocaleString('en-US',{maximumFractionDigits:r.price<10?4:2})+'</b><span class="chg '+cls(r.p)+'"><span class="n">'+(r.p>0?'▲ ':r.p<0?'▼ ':'')+Math.abs(r.p).toFixed(2)+'%</span></span></div>'}).join('')+'</div><div class="head"><small class="up">'+num(up)+' مثبت</small><small class="dn">'+num(dn)+' منفی</small></div></div>'}
function commo(){if(Date.now()-cmAt<60000)return;cmAt=Date.now();getj('/api/commodity').then(function(d){cm=d;if($('commod'))$('commod').innerHTML=commocard()}).catch(function(){})}
var ix=null,ixAt=0;
function ixcard(){if(!ix||!ix.rows.length)return'';var chg=function(v,c){return per(v-c?c/(v-c)*100:0)};
return '<div class="tiles">'+ix.rows.map(function(r){return '<div>'+r.name+'<b>'+num(r.v)+'</b><span class="'+cls(r.c)+'">'+num(r.c)+' '+chg(r.v,r.c)+'</span>'+(r.ew?'<br>هم‌وزن '+num(r.ew)+' <span class="'+cls(r.ewc)+'">'+chg(r.ew,r.ewc)+'</span>':'')+(r.mv?'<br>ارزش بازار '+money(r.mv):'')+'</div>'}).join('')+'</div>'}
function indexcards(){if(Date.now()-ixAt<60000)return;ixAt=Date.now();getj('/api/index').then(function(d){ix=d;if($('index'))$('index').innerHTML=ixcard()}).catch(function(){})}
function extra(id,last){getj('/api/extra?id='+id).then(function(d){if(id!==cur)return;var h='',n=d.nav,i=d.info,line=function(l,v){return '<div class="line"><span>'+l+'</span><span>'+v+'</span></div>'};
if(n){var gap=n.predtran?(last-n.predtran)/n.predtran*100:0;h+='<div class="card"><div class="head"><b>NAV صندوق</b><small>'+esc(n.date)+' '+esc(n.time)+'</small></div>'+line('NAV ابطال',num(n.predtran)+' ریال')+line('NAV صدور',num(n.psubtran)+' ریال')+line(gap>=0?'حباب آخرین قیمت':'تخفیف آخرین قیمت',per(gap))+'</div>'}
if(i){var span=function(a,b){return a&&b?num(a)+' تا '+num(b):'-'};h+='<div class="card"><b>اطلاعات تکمیلی</b>'+line('وضعیت',esc(i.state||'-'))+line('تابلو',esc(i.m_board||'-'))+line('ارزش بازار',i.mv?money(i.mv):'-')+line('سهام شناور',i.ff?num(i.ff)+'٪':'-')+line('میانگین حجم ماه',i.tvol_avg_1m?count(i.tvol_avg_1m):'-')+line('P/E گروه',i.g_pe?'<span class="n">'+esc(i.g_pe)+'</span>':'-')+line('P/S',i.ps?'<span class="n">'+esc(i.ps)+'</span>':'-')+line('بازه هفته',span(i.pmin_1w,i.pmax_1w))+line('بازه سال',span(i.pmin_1y,i.pmax_1y))+'</div>';
if(i.assembly.length)h+='<div class="card"><b>مجامع</b>'+i.assembly.map(function(a){return '<div class="line"><span>'+esc(a.t)+'</span><small>'+esc(a.d)+'</small></div>'}).join('')+'</div>'}
$('extra').innerHTML=h}).catch(function(){})}
var ex=null,exAt=0;
function excard(){if(!ex||!ex.days.length)return'';return '<div class="card"><b>سررسیدهای ۵ روز آینده</b>'+ex.days.map(function(d){return '<div class="line" style="display:block"><small>'+(d.left===0?'امروز':num(d.left)+' روز دیگر')+' | '+esc(d.date)+'</small><div>'+d.bases.map(function(b){return '<button class="tag" data-id="'+esc(b.id)+'">'+esc(b.s)+' ('+num(b.n)+')</button>'}).join('')+'</div></div>'}).join('')+'<small>عدد داخل پرانتز تعداد قراردادهاست.</small></div>'}
function expiry(){if(Date.now()-exAt<60000)return;exAt=Date.now();getj('/api/expiry').then(function(d){ex=d;if($('expiry'))$('expiry').innerHTML=excard()}).catch(function(){})}
function codal(){var id=cur;$('codal').textContent='در حال دریافت…';getj('/api/codal?id='+id).then(function(d){if(id!==cur)return;var a=function(u,l){return u?'<a class="tag" style="text-decoration:none;border:1px solid var(--ln)" target="_blank" rel="noopener" href="'+esc(u)+'">'+l+'</a>':''};
$('codal').innerHTML='<b>اطلاعیه‌های کدال</b>'+(d.rows.map(function(r){return '<div class="line" style="display:block"><div>'+esc(r.t)+'</div><small>'+esc(r.d||'')+'</small><div>'+a(r.link,'مشاهده')+a(r.pdf,'PDF')+a(r.excel,'Excel')+'</div></div>'}).join('')||'<p>اطلاعیه‌ای نیست.</p>')}).catch(function(e){if(id===cur)$('codal').innerHTML=esc(e.message)+' <button id="cd">تلاش دوباره</button>'})}
function holders(){var id=cur;$('holders').textContent='در حال دریافت…';getj('/api/holders?id='+id).then(function(d){if(id!==cur)return;$('holders').innerHTML='<b>سهامداران عمده</b>'+(d.rows.map(function(h){return '<div class="line" style="display:block"><div>'+esc(h.n)+'</div><div class="head"><small>'+count(h.v)+' سهم'+(h.c?' | تغییر <span class="n '+cls(h.c)+'">'+(h.c>0?'+':'-')+'</span> '+count(Math.abs(h.c)):'')+'</small><b><span class="n">'+h.pc.toFixed(2)+'%</span></b></div><div class="pbar"><i style="width:'+Math.min(100,h.pc)+'%"></i></div></div>'}).join('')||'<p>موردی نیست.</p>')}).catch(function(){if(id===cur)$('holders').innerHTML='دریافت نشد. <button id="hd">تلاش دوباره</button>'})}
function today(){var id=cur;$('today').textContent='در حال دریافت…';getj('/api/intraday?id='+id).then(function(d){if(id!==cur)return;var v=d.v.filter(function(c){return c[3]>0});if(!v.length){$('today').textContent='معامله‌ای نیست.';return}
var w=300/Math.max(v.length,30),lo=Math.min.apply(null,v.map(function(c){return c[2]||c[3]})),hi=Math.max.apply(null,v.map(function(c){return c[1]||c[3]})),mv=Math.max.apply(null,v.map(function(c){return c[4]}))||1,y=function(p){return 140-(p-lo)/((hi-lo)||1)*135};
$('today').innerHTML='<b>نمودار امروز (۲ دقیقه‌ای)</b><br><small>بالاترین '+num(hi)+'، پایین‌ترین '+num(lo)+'، آخرین '+num(v[v.length-1][3])+'</small><svg viewBox="0 0 300 190" preserveAspectRatio="none" style="height:190px">'+v.map(function(c,i){var x=i*w,col=c[3]>=c[0]?'var(--up)':'var(--dn)';return '<path stroke="'+col+'" d="M'+(x+w/2)+' '+y(c[1])+'V'+y(c[2])+'"/><rect fill="'+col+'" x="'+(x+w*.15)+'" width="'+w*.7+'" y="'+y(Math.max(c[0],c[3]))+'" height="'+Math.max(1,Math.abs(y(c[0])-y(c[3])))+'"/><rect fill="'+col+'" opacity=".4" x="'+(x+w*.15)+'" width="'+w*.7+'" y="'+(190-c[4]/mv*40)+'" height="'+c[4]/mv*40+'"/>'}).join('')+'</svg>'}).catch(function(){if(id===cur)$('today').innerHTML='دریافت نشد. <button id="itb">تلاش دوباره</button>'})}
function optcard(o,price){if(!o)return'';var line=function(l,v){return '<div class="line"><span>'+l+'</span><span>'+v+'</span></div>'},itm=o.call?o.basePrice>o.strike:o.basePrice<o.strike;
return '<div class="card" data-p="p"><div class="head"><b>اختیار '+(o.call?'خرید':'فروش')+'</b><span class="'+(itm?'up':'dn')+'">'+(itm?'در سود':'در سود نیست')+'</span></div>'+line('دارایی پایه','<button class="tag" data-id="'+esc(o.baseId)+'">'+esc(o.base)+'</button>')+line('قیمت دارایی پایه',num(o.basePrice))+line('قیمت اعمال',num(o.strike))+line('سررسید',esc(o.end)+' ('+num(o.days)+' روز)')+line('اندازه قرارداد',num(o.size))+line('موقعیت‌های باز',num(o.oi))+(price?line('سربه‌سر بدون کارمزد',num(o.call?o.strike+price:o.strike-price)):'')+'</div>'}
function trades(){var id=cur;$('trades').textContent='در حال دریافت…';getj('/api/trades?id='+id).then(function(d){if(id!==cur)return;if(!d.n){$('trades').textContent='معامله‌ای نیست.';return}
var table=function(title,list){return '<p><b>'+title+'</b></p><table><tr><th>ساعت</th><th>حجم</th><th>قیمت</th></tr>'+list.map(function(t){return '<tr><td><span class="n">'+esc(t.t)+'</span></td><td>'+count(t.v)+'</td><td>'+num(t.p)+'</td></tr>'}).join('')+'</table>'};
$('trades').innerHTML='<b>ریزمعاملات آخرین روز معاملاتی</b><div class="trio"><div><small>تعداد</small><b>'+num(d.n)+'</b></div><div><small>حجم کل</small><b>'+count(d.vol)+'</b></div><div><small>میانگین هر معامله</small><b>'+count(d.avg)+'</b></div></div>'+table('۵ معامله بزرگ',d.big)+table('۱۵ معامله آخر',d.last)}).catch(function(){if(id===cur)$('trades').innerHTML='دریافت نشد. <button id="tx">تلاش دوباره</button>'})}
var imKind='cert',imData={},imAt={},imOpen={};
function imedraw(){var d=imData[imKind];if(!d){$('imelist').textContent='در حال دریافت…';return}var q=$('imeq').value.trim(),rows=d.rows.filter(function(r){return !q||((r.t||'')+' '+(r.s||'')).indexOf(q)>=0});
var cell=function(v){return v===null||v===undefined?'-':num(v)};
$('imelist').innerHTML='<p><small>دریافت: '+new Date(d.at).toLocaleTimeString('fa-IR')+(imKind==='physical'?' | معاملات چند روز اخیر':'')+'</small></p>'+(rows.map(function(r){var key=imKind+r.t+r.s;
return '<details class="card" data-k="'+esc(key)+'"'+(imOpen[key]?' open':'')+'><summary><span class="head"><span>'+esc(r.t)+'</span><span>'+(r.price?num(r.price):'-')+' '+(r.p===null?'':per(r.p))+'</span></span><small>'+esc(r.s||'')+'</small></summary>'+
r.info.concat(r.val?[['ارزش معاملات',{m:r.val}]]:[]).map(function(x){var v=x[1];return '<div class="line"><span>'+x[0]+'</span><span>'+(v===null||v===undefined?'-':v.m?money(v.m):typeof v==='number'?num(v):esc(v))+'</span></div>'}).join('')+
(r.book&&r.book.some(function(o){return o[1]||o[2]})?'<table><tr><th>حجم</th><th>خرید</th><th>فروش</th><th>حجم</th></tr>'+r.book.map(function(o){return '<tr>'+o.map(function(v){return '<td>'+cell(v)+'</td>'}).join('')+'</tr>'}).join('')+'</table>':'')+'</details>'}).join('')||'<div class="card">موردی نیست.</div>');
[].forEach.call($('imelist').querySelectorAll('details'),function(e){e.ontoggle=function(){imOpen[e.getAttribute('data-k')]=e.open}})}
function ime(){chips('imek',[['cert','گواهی سپرده'],['fund','صندوق کالایی'],['future','آتی'],['option','اختیار'],['physical','فیزیکی']],imKind,function(v){imKind=v;if(!imData[v])imAt[v]=0;imedraw();ime()});var k=imKind;if(Date.now()-(imAt[k]||0)<60000){if(!$('imelist').innerHTML)imedraw();return}imAt[k]=Date.now();if(!imData[k])imedraw();getj('/api/ime?k='+k).then(function(d){imData[k]=d;if(k===imKind)imedraw()}).catch(function(e){imAt[k]=/سهمیه|ایتا/.test(e.message)?Infinity:0;if(k===imKind&&!imData[k])$('imelist').textContent='داده دریافت نشد: '+e.message})}
var aiData={};
function aiInner(kind,arg,title){var d=aiData[kind+'|'+arg],btn=function(l){return '<button class="aibtn" data-ai="'+esc(kind+'|'+arg+'|'+title)+'">✨ '+l+'</button>'};
var top='<div class="aitop"><span class="aiorb">✦</span><div><b>تحلیل هوش مصنوعی</b><small>'+title+'</small></div></div>';
if(!d)return top+'<div class="aitags"><span>📰 خبرهای تازه</span><span>📈 دلایل تغییر قیمت</span><span>🗓️ رویدادهای مهم</span></div>'+btn('دریافت تحلیل خبری')+'<small class="aihint">جستجوی عمیق در وب، حدود ۲۰ ثانیه</small>';
if(d.wait)return top+'<div class="aiwait"><i></i><i></i><i></i><i></i></div><small class="aihint">در حال خواندن خبرها و جمع‌بندی…</small>';
if(d.err)return top+'<p>'+esc(d.err)+'</p>'+btn('تلاش دوباره');
return '<div class="head"><b>🔎 '+title+'</b><small>'+new Date(d.at).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'})+'</small></div>'+aiText(d.ans)+'<small class="ainote">تهیه‌شده با هوش مصنوعی؛ ممکن است خطا داشته باشد و توصیه‌ی خرید یا فروش نیست.</small>'}
// متن خام را به تیتر، مورد و بند تبدیل می‌کند؛ لینک‌ها و نشانه‌ها حذف می‌شوند
function aiText(t){var out='',items=[],lead=true;
var flush=function(){if(items.length){out+='<ul class="ailist">'+items.map(function(x){return '<li>'+x+'</li>'}).join('')+'</ul>';items=[]}};
var inline=function(x){return esc(x.replace(/\*\*/g,'')).replace(/[0-9۰-۹]+(?:[.,٫٬\/][0-9۰-۹]+)*(?:\s?(?:درصد|٪|%))?/g,'<em>$&</em>')};
String(t).replace(/\(?\[[^\]]*\]\(https?:[^)]*\)\)?/g,'').replace(/https?:\/\/\S+/g,'').split('\n').forEach(function(l){l=l.trim();if(!l||/^[-=_*|: ]+$/.test(l))return;
var item=l.match(/^(?:[-•–]|\*(?!\*)|[0-9۰-۹]+[.)])\s+(.*)/);
if(item){items.push(inline(item[1]));lead=false;return}
flush();var plain=l.replace(/^#+\s*/,'').replace(/\*\*/g,'');
if(/^#/.test(l)||(plain.length<50&&!/[.!؟]$/.test(plain)))out+='<h4 class="aih">'+esc(plain.replace(/[:：]$/,''))+'</h4>';
else{out+='<p class="'+(lead?'ailead':'aip')+'">'+inline(plain)+'</p>'}lead=false});
flush();return out}
function aiBox(kind,arg,title){return '<div class="card aicard" id="ai-'+kind+'" data-k="'+esc(kind+'|'+arg)+'">'+aiInner(kind,arg,title)+'</div>'}
function askai(spec){var p=spec.split('|'),kind=p[0],arg=p[1],title=p[2],key=kind+'|'+arg;
var paint=function(){var e=$('ai-'+kind);if(e&&e.getAttribute('data-k')===key)e.innerHTML=aiInner(kind,arg,title)};
aiData[key]={wait:1};paint();getj('/api/ai?k='+kind+'&a='+encodeURIComponent(arg)).then(function(d){aiData[key]=d;paint()}).catch(function(e){aiData[key]={err:e.message||'دریافت نشد'};paint()})}
var rp=null;
function rpMood(d){return d.pos>d.neg*1.3?'🟢 بازار سبز':d.neg>d.pos*1.3?'🔴 بازار قرمز':'🟡 بازار متعادل'}
function reportpage(){if(!rp)$('report').innerHTML='<div class="card">در حال تهیه‌ی گزارش…</div>';getj('/api/report').then(function(d){rp=d;stamp(d.at);
var line=function(l,v){return '<div class="line"><span>'+l+'</span><span>'+v+'</span></div>'},net=function(v){return '<span class="'+cls(v)+'">'+money(Math.abs(v))+(v>0?' ورود':v<0?' خروج':'')+'</span>'};
var sym=function(x){return x?'<button class="tag" data-id="'+esc(x.id)+'">'+esc(x.s)+'</button> '+money(x.v):'-'};
var two=function(title,a,b,isSym){var col=function(h,l,c){return '<div><b class="'+c+'">'+h+'</b>'+(l.map(function(x){return '<div class="line" style="display:block">'+(isSym?'<button class="tag" data-id="'+esc(x.id)+'">'+esc(x.s)+'</button>':'<span>'+esc(x.s)+'</span>')+'<br><small>'+money(x.v)+'</small></div>'}).join('')||'<p><small>موردی نیست</small></p>')+'</div>'};
return '<div class="card"><b>'+title+'</b><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px">'+col('🟢 ورود',a,'up')+col('🔴 خروج',b,'dn')+'</div></div>'};
var i=d.index[0],total=d.pos+d.neg||1,o=d.options;
$('report').innerHTML='<div class="card"><b style="font-size:16px">'+rpMood(d)+'</b>'+(i?'<p>شاخص کل '+num(i.v)+' '+per(i.v-i.c?i.c/(i.v-i.c)*100:0)+(i.ew?' | هم‌وزن '+per(i.ew-i.ewc?i.ewc/(i.ew-i.ewc)*100:0):'')+'</p>':'')+
'<div class="ratio"><div class="b" style="flex:'+(d.pos||1)+'">'+num(d.pos)+' مثبت</div><div class="s" style="flex:'+(d.neg||1)+'">'+num(d.neg)+' منفی</div></div>'+line('ارزش معاملات سهام',money(d.value))+line('خالص پول حقیقی',net(d.flow))+line('ارزش صف خرید',money(d.buyQ))+line('ارزش صف فروش',money(d.sellQ))+line('سنگین‌ترین صف خرید',sym(d.qb))+line('سنگین‌ترین صف فروش',sym(d.qs))+'</div>'+
two('💰 پول حقیقی در نمادها',d.in,d.out,true)+two('🏭 پول حقیقی در صنایع',d.secIn,d.secOut,false)+
(o?'<div class="card"><b>🎯 بازار اختیار</b><table><tr><th></th><th>کال</th><th>پوت</th></tr><tr><td>ارزش معاملات</td><td>'+money(o.call.value)+'</td><td>'+money(o.put.value)+'</td></tr><tr><td>پول حقیقی</td><td>'+net(o.call.flow)+'</td><td>'+net(o.put.flow)+'</td></tr><tr><td>موقعیت باز</td><td>'+count(o.call.oi)+'</td><td>'+count(o.put.oi)+'</td></tr></table></div>':'')+
'<div class="act"><button class="wide" id="rpshare">ارسال گزارش در ایتا</button></div>';
$('rpshare').onclick=function(){var names=function(l){return l.map(function(x){return x.s}).join('، ')||'-'},text=rpMood(rp)+'\n'+num(rp.pos)+' مثبت، '+num(rp.neg)+' منفی\nخالص پول حقیقی: '+(rp.flow>0?'ورود':'خروج')+'\nبیشترین ورود: '+names(rp.in)+'\nبیشترین خروج: '+names(rp.out),url='https://eitaa.com/share/url?url='+encodeURIComponent(APP||location.origin)+'&text='+encodeURIComponent(text);if(E){try{E.openEitaaLink(url)}catch(e){}}else window.open(url,'_blank','noopener')}}).catch(function(e){if(!rp)$('report').innerHTML='<div class="card">گزارش دریافت نشد.</div>'})}
function overview(){expiry();indexcards();commo();getj('/api/overview').then(function(d){stamp(d.at);
var m=$('market'),keep=[].map.call(m.querySelectorAll('.tape,.gold'),function(e){return e.scrollLeft});
m.innerHTML=tape(d.top)+summary(d)+aiBox('market','','خبرهای امروز بورس')+goldfunds(d.gold)+
'<div class="act"><button data-go="symbols">تحلیل تک سهم<small>تابلوخوانی یک نماد</small></button><button data-go="compare">مقایسه‌ی صنعت<small>امتیاز نمادها کنار هم</small></button><button onclick="plans()">⭐ اشتراک<small>سهمیه و خرید</small></button><button class="wide" data-go="report">📋 گزارش بازار<small>پول حقیقی، صف‌ها، صنایع و اختیار در یک نگاه</small></button><button data-go="ime">بورس کالا<small>گواهی، صندوق، آتی، اختیار و فیزیکی</small></button></div>'+
breadth(d)+queues(d)+'<div class="card">'+gauge(d.dem+d.sup?d.dem/(d.dem+d.sup):.5,'سهم سفارش خرید از کل سفارش‌ها')+'</div><div class="card stats">'+stat(num(d.above),'آخرین بالای پایانی','up')+stat(num(d.below),'آخرین زیر پایانی','dn')+stat((d.bc&&d.sv&&d.sc?(d.bv/d.bc)/(d.sv/d.sc):0).toFixed(2),'قدرت خریدار حقیقی','')+stat(money(d.flow),'ورود پول حقیقی',cls(d.flow))+'</div>'+
groups(d.groups)+'<div class="card"><b>نقشه‌ی بازار</b>'+tree(d.map)+'</div>'+hist(d.dist)+'<p><b>۱۰ سهم برتر امروز از نظر ارزش معاملات</b></p>'+d.top.map(function(r){return row(r)}).join('')+'<div id="commod">'+commocard()+'</div>'+aiBox('world','','خبرهای طلا، فلزات و نفت')+'<div id="expiry">'+excard()+'</div>';
[].forEach.call(m.querySelectorAll('.tape,.gold'),function(e,i){e.scrollLeft=keep[i]||0})}).catch(fail('market'))}
var xmode='all',xrows=null,auto=null,autoAt=0;
// اول مستقیم از دستگاه کاربر؛ اگر نشد از سرور برنامه
function tether(){if(Date.now()-autoAt<60000)return;autoAt=Date.now();
getj('https://apiv2.nobitex.ir/market/stats?srcCurrency=usdt&dstCurrency=rls').then(function(d){var v=+d.stats['usdt-rls'].latest/10;if(!(v>0))throw 0;return{toman:v,at:Date.now()}}).catch(function(){return getj('/api/usdt')}).then(function(d){auto=d;coinlist()}).catch(function(){coinlist()})}
function rate(){$('xrate').innerHTML=auto?num(auto.toman)+' تومان':'دریافت نشد';
$('xsrc').textContent=auto?'(نوبیتکس، '+new Date(auto.at).toLocaleTimeString('fa-IR')+')':'';return auto?auto.toman:0}
function usd(v){return '<span class="n">$'+v.toLocaleString('en-US',v>=1?{maximumFractionDigits:2}:{maximumSignificantDigits:4})+'</span>'}
var xg=null,xgAt=0;
function big(v){var u=v>=1e12?[1e12,'T']:v>=1e9?[1e9,'B']:[1e6,'M'];return '<span class="n">$'+(v/u[0]).toLocaleString('en-US',{maximumFractionDigits:2})+u[1]+'</span>'}
function mood(v){return v<25?'ترس شدید':v<45?'ترس':v<56?'خنثی':v<76?'طمع':'طمع شدید'}
function arc(v){return '<div class="gauge"><svg viewBox="0 0 160 90"><path d="M15 80A65 65 0 0 1 145 80" fill="none" stroke="var(--ln)" stroke-width="14"/><path d="M15 80A65 65 0 0 1 145 80" fill="none" stroke="#f7931a" stroke-width="14" pathLength="100" stroke-dasharray="'+v+' 100"/></svg></div>'}
function drawglobal(){if(!xg)return;var g=xg.g,f=xg.fear,h='<div class="grid">';
if(f!==null)h+='<div class="card">'+gauge(f/100,'<b>'+num(f)+' · '+mood(f)+'</b><br><small>ترس و طمع، منبع: Alternative.me</small>')+'</div>';
if(g)h+='<div class="card gauge">'+arc(g.dom)+'<b class="n">'+g.dom.toFixed(1)+'%</b><br><small>سهم بیت‌کوین از بازار</small></div><div class="card"><small>ارزش کل بازار</small><br><b>'+big(g.cap)+'</b><br>'+per(g.capChange)+'</div><div class="card"><small>حجم ۲۴ ساعته</small><br><b>'+big(g.vol)+'</b><br>'+per(g.volChange)+'</div>';
$('xover').innerHTML=h+'</div>'}
function cglobal(force){if(!force&&Date.now()-xgAt<60000)return;xgAt=Date.now();getj('/api/cglobal').then(function(d){xg=d;drawglobal()}).catch(function(){if(!xg)$('xover').innerHTML='<div class="card"><small>نمای کلی بازار دریافت نشد؛ دکمه‌ی به‌روزرسانی را بزنید.</small></div>'})}
var xsel='',xy=0;
function coinpage(toman){var r=xrows.filter(function(x){return x.id===xsel})[0],on=get('cw',[]).indexOf(xsel)>=0;$('crypto').classList.add('one');
var back='<button id="xback">بازگشت</button>';if(!r){$('xlist').innerHTML=back+'<div class="card">این ارز دیگر در ۱۰۰ ارز اول نیست.</div>';return}
var line=function(l,v){return '<div class="line"><span>'+l+'</span><span>'+v+'</span></div>'},coins=function(v){return v>0?num(v)+' '+esc(r.s):'-'};
$('xlist').innerHTML=back+' <button data-coin="'+esc(r.id)+'">'+(on?'★ حذف از ارزهای من':'☆ افزودن به ارزهای من')+'</button>'+
'<div class="card quote '+cls(r.p)+'"><div class="head"><div><b>'+esc(r.n)+'</b><br><small>'+esc(r.s)+' | رتبه '+num(r.rank)+'</small></div><div class="e"><div class="big">'+usd(r.price)+'</div>'+per(r.p)+' <small>۲۴ ساعت</small></div></div>'+(toman>0?'<div>معادل تومانی: <b>'+(r.price*toman).toLocaleString('fa-IR',r.price*toman<100?{maximumSignificantDigits:4}:{maximumFractionDigits:0})+'</b> تومان</div>':'')+'</div>'+coinmarket(r.s)+aiBox('coin',r.s,'خبرهای این ارز')+
'<div class="card"><b>تغییرات</b>'+line('یک ساعت',per(r.hour))+line('۲۴ ساعت',per(r.p))+line('هفت روز',per(r.week))+'</div>'+
'<div class="card"><b>اطلاعات بازار</b>'+line('ارزش بازار',big(r.cap))+line('حجم ۲۴ ساعته',big(r.vol))+line('عرضه‌ی در گردش',coins(r.supply))+line('کل عرضه',coins(r.total))+line('قیمت به بیت‌کوین','<span class="n">'+r.btc.toLocaleString('en-US',{maximumSignificantDigits:4})+' BTC</span>')+'</div>'}
// آمار ۲۴ ساعته و دفتر سفارش از نوبیتکس، مستقیم از دستگاه کاربر
var nbx={},nbxAt={};
function coinmarket(sym){var usdt=sym==='USDT'||(get('cunit','t')==='d'),pair=sym+(usdt?'USDT':'IRT');if(usdt&&sym==='USDT')pair='USDTIRT';
if(!/^[A-Z0-9]+$/.test(pair))return'';
if(Date.now()-(nbxAt[pair]||0)>10000){nbxAt[pair]=Date.now();var quote=/USDT$/.test(pair)&&pair!=='USDTIRT'?'usdt':'rls',src=sym.toLowerCase();
Promise.all([getj('https://apiv2.nobitex.ir/v3/orderbook/'+pair),getj('https://apiv2.nobitex.ir/market/stats?srcCurrency='+src+'&dstCurrency='+quote)]).then(function(a){if(a[0].status!=='ok')throw 0;nbx[pair]={ob:a[0],st:a[1].stats&&a[1].stats[src+'-'+quote],at:Date.now()};if(xsel&&!cur)coinlist()}).catch(function(){if(!nbx[pair]){nbx[pair]={fail:1};if(xsel&&!cur)coinlist()}})}
var d=nbx[pair];if(!d)return'<div class="card">در حال دریافت بازار نوبیتکس…</div>';if(d.fail){delete nbx[pair];return'<div class="card">بازار این ارز در نوبیتکس دریافت نشد.</div>'}
var rial=!/USDT$/.test(pair)||pair==='USDTIRT',val=function(v){v=+v/(rial?10:1);return'<span class="n">'+v.toLocaleString('en-US',v>=1?{maximumFractionDigits:2}:{maximumSignificantDigits:4})+'</span>'},unit=rial?'تومان':'تتر',h='';
var line=function(l,v){return '<div class="line"><span>'+l+'</span><span>'+v+' <small>'+unit+'</small></span></div>'},st=d.st;
if(st)h+='<div class="card"><b>۲۴ ساعت اخیر در نوبیتکس</b>'+line('آخرین قیمت',val(st.latest))+line('کمترین',val(st.dayLow))+line('بیشترین',val(st.dayHigh))+line('نوسان',val(st.dayHigh-st.dayLow))+'<div class="line"><span>حجم معاملات</span><span><span class="n">'+(+st.volumeSrc).toLocaleString('en-US',{maximumFractionDigits:4})+'</span> '+esc(sym)+'</span></div></div>';
var side=function(list,desc){return (list||[]).map(function(x){return[+x[0],+x[1]]}).sort(function(a,b){return desc?b[0]-a[0]:a[0]-b[0]}).slice(0,8)};
var x=side(d.ob.asks),y=side(d.ob.bids,true);if(x.length&&y.length&&x[0][0]<y[0][0]){var t=x;x=side(d.ob.bids);y=side(d.ob.asks,true)}
var max=Math.max.apply(null,x.concat(y).map(function(o){return o[1]}))||1,sum=function(l){return l.reduce(function(a,o){return a+o[1]},0)},tb=sum(y),ts=sum(x),pb=tb+ts?Math.round(tb/(tb+ts)*100):50;
var row=function(c){return function(o){return '<div class="'+c+'" style="--w:'+(o[1]/max*100)+'%"><span class="n">'+o[1].toLocaleString('en-US',{maximumSignificantDigits:6})+'</span>'+val(o[0])+'</div>'}};
return h+'<div class="card"><div class="head"><b>دفتر سفارش</b><small>'+esc(sym)+' / '+unit+'، '+new Date(d.at).toLocaleTimeString('fa-IR')+'</small></div><div class="ratio"><div class="b" style="flex:'+pb+'">خرید <span class="n">'+pb+'%</span></div><div class="s" style="flex:'+(100-pb)+'">فروش <span class="n">'+(100-pb)+'%</span></div></div><div class="head"><small>مقدار</small><small>قیمت ('+unit+')</small></div><div class="cob">'+x.reverse().map(row('s')).join('')+'<div class="mid">'+val(d.ob.lastTradePrice)+'</div>'+y.map(row('b')).join('')+'</div></div>'}
function closecoin(){xsel='';try{E.BackButton.hide()}catch(e){}coinlist();scrollTo(0,xy)}
function coinlist(){chips('xmode',[['all','۱۰۰ ارز اول'],['up','بیشترین رشد'],['down','بیشترین افت'],['vol','بیشترین حجم'],['mine','ارزهای من']],xmode,function(v){xmode=v;coinlist()});
var toman=rate();if(!xrows)return;if(xsel)return coinpage(toman);$('crypto').classList.remove('one');var q=$('xq').value.trim().toLowerCase(),w=get('cw',[]);
var rows=xrows.filter(function(r){return(xmode!=='mine'||w.indexOf(r.id)>=0)&&(!q||(r.s+' '+r.n).toLowerCase().indexOf(q)>=0)});
if(xmode==='up')rows.sort(function(a,b){return b.p-a.p});if(xmode==='down')rows.sort(function(a,b){return a.p-b.p});if(xmode==='vol')rows.sort(function(a,b){return b.vol-a.vol});
var unit=get('cunit','t')==='t'&&toman>0?'t':'d';chips('xunit',[['t','بر پایه تومان'],['d','بر پایه دلار']],unit,function(v){put('cunit',v);coinlist()});
var price=function(r){var t=r.price*toman;return unit==='d'?usd(r.price):(t<100?'<span class="n">'+t.toLocaleString('fa-IR',{maximumSignificantDigits:4})+'</span>':num(t))+' <small>تومان</small>'};
$('xlist').innerHTML=rows.map(function(r){var on=w.indexOf(r.id)>=0;return '<div class="card row" data-open="'+esc(r.id)+'" role="button" tabindex="0"><div class="who"><button class="fav" data-coin="'+esc(r.id)+'" aria-label="دیده‌بان" aria-pressed="'+on+'">'+(on?'★':'☆')+'</button><span class="sym">'+esc(r.s)+'</span><div><b>'+esc(r.n)+'</b><br><small>حجم '+big(r.vol)+'</small></div></div><div class="e"><b>'+price(r)+'</b><br><span class="chg '+cls(r.p)+'"><span class="n">'+(r.p>0?'▲ ':r.p<0?'▼ ':'')+Math.abs(r.p).toFixed(2)+'%</span></span></div></div>'}).join('')||'<div class="card">'+(xmode==='mine'&&!q?'هنوز ارزی را ستاره نکرده‌اید.':'ارزی پیدا نشد.')+'</div>'}
function crypto(){cglobal();tether();coinlist();getj('/api/crypto').then(function(d){xrows=d.rows;stamp(d.at);coinlist()}).catch(function(e){if(!xrows)fail('xlist')(e)})}
var csec='';
function compare(){var q=$('cq').value.trim();getj('/api/compare?sec='+encodeURIComponent(csec)+'&q='+encodeURIComponent(q)).then(function(d){stamp(d.at);
if(document.activeElement!==$('csec')){$('csec').innerHTML='<option value="">همه‌ی صنایع</option>'+d.sectors.map(function(n){return '<option'+(n===d.sec?' selected':'')+'>'+esc(n)+'</option>'}).join('')}
var heat=function(v){return 'background:hsla('+Math.max(0,Math.min(1,v))*120+',70%,45%,.2)'};
$('ctable').innerHTML='<table><tr><th>نماد</th><th>امتیاز</th><th>تغییر</th><th>قدرت خریدار</th><th>حجم به مبنا</th><th>P/E</th></tr>'+d.rows.map(function(r){return '<tr data-id="'+esc(r.id)+'"><td><b>'+esc(r.s)+'</b></td><td style="'+heat(r.score/100)+'">'+num(r.score)+'</td><td style="'+heat((r.p+5)/10)+'">'+per(r.p)+'</td><td style="'+heat(r.power/2)+'">'+r.power.toFixed(2)+'</td><td style="'+heat(r.vol/3)+'">'+r.vol.toFixed(1)+'</td><td>'+(r.pe||'-')+'</td></tr>'}).join('')+'</table>'}).catch(fail('ctable'))}
var dby='sec';
function donut(rows,pf){var g={},sum=0;rows.forEach(function(r){var a=pf[r.id];if(!a)return;var v=a[0]*r.last,n=(dby==='sec'?r.sec:r.s)||'سایر';g[n]=(g[n]||0)+v;sum+=v});if(!sum)return'';
var c=['#6366f1','#f59e0b','#10b981','#ec4899','#0ea5e9','#8b5cf6','#64748b'],at=0,parts=[],legend='';
Object.keys(g).sort(function(a,b){return g[b]-g[a]}).forEach(function(k,i){var w=g[k]/sum*100,col=c[i%c.length];parts.push(col+' '+at+'% '+(at+w)+'%');at+=w;legend+='<div><span style="color:'+col+'">●</span> '+esc(k)+' <span class="n">'+w.toFixed(0)+'%</span></div>'});
return '<div class="card"><b>ترکیب سبد</b> <button class="tag" id="dby">'+(dby==='sec'?'به تفکیک نماد':'به تفکیک صنعت')+'</button><div class="donut" style="background:conic-gradient('+parts.join(',')+')"></div>'+legend+'</div>'}
function list(){var my=++seq,q=$('q').value.trim(),u='/api/list?t='+t+'&sort='+sort+'&f='+flt+'&sec='+encodeURIComponent(sec)+'&q='+encodeURIComponent(q);
if(t==='w'&&!q){var w=get('w',[]);if(!w.length){$('list').innerHTML='<div class="card">دیده‌بان خالی است. نمادی را باز کنید و آن را اضافه کنید.</div>';return}u='/api/list?ids='+w.join(',')}
getj(u).then(function(d){if(my!==seq)return;stamp(d.at);$('list').innerHTML='<p class="mut">'+num(d.total)+' نماد</p>'+(d.rows.map(function(r){return row(r)}).join('')||'نمادی پیدا نشد.')}).catch(fail('list'))}
var fmode='sum';
function hideValues(){$('fbody').className=get('hide',0)?'hide':''}
function folio(){hideValues();chips('fmode',[['sum','نمای کلی'],['mix','ترکیب دارایی'],['al','هشدارها'],['j','ژورنال']],fmode,function(v){fmode=v;folio()});
if(fmode==='al')return alerts();if(fmode==='j')return journal();
var m=fmode,pf=get('pf',{}),ids=Object.keys(pf);if(!ids.length){$('fbody').innerHTML='<div class="card">سبد خالی است. در صفحه‌ی هر نماد تعداد و قیمت خرید را ثبت کنید.</div>';return}
getj('/api/list?ids='+ids.join(',')).then(function(d){if(m!==fmode)return;stamp(d.at);var v=0,c=0,rows=d.rows.filter(function(r){return pf[r.id]});
rows.forEach(function(r){v+=pf[r.id][0]*r.last;c+=pf[r.id][0]*pf[r.id][1]});
var hs=get('ph',{});if(rows.length===ids.length&&v){hs[new Date().toISOString().slice(0,10)]=v;Object.keys(hs).sort().slice(0,-90).forEach(function(k){delete hs[k]});put('ph',hs)}
var days=Object.keys(hs).sort().map(function(k){return hs[k]});
$('fbody').innerHTML=m==='mix'?donut(rows,pf)+rows.map(function(r){var w=pf[r.id][0]*r.last/(v||1)*100;return row(r,'<span class="n">'+w.toFixed(1)+'%</span>')+'<div class="pbar"><i style="width:'+w+'%"></i></div>'}).join(''):
'<div class="card hero"><div class="mut">ارزش دارایی</div><div class="big">'+money(v)+'</div><div>سود/زیان '+money(v-c)+' (<span class="n">'+(c?(v-c)/c*100:0).toFixed(2)+'%</span>)</div></div>'+(days.length>1?'<div class="card"><small>روند ارزش سبد (روزهایی که این صفحه را باز کرده‌اید)</small>'+spark(days)+'</div>':'')+rows.map(function(r){var a=pf[r.id],g=a[0]*(r.last-a[1]);return row(r,'<span class="'+cls(g)+'">سود/زیان '+money(g)+'</span>')}).join('')}).catch(fail('fbody'))}
function spark(a){var lo=Math.min.apply(null,a),hi=Math.max.apply(null,a);return '<svg viewBox="0 0 300 100" preserveAspectRatio="none"><polyline fill="none" stroke="var(--ac)" stroke-width="2" points="'+a.map(function(y,i){return i/(a.length-1)*300+','+(95-(y-lo)/((hi-lo)||1)*90)}).join(' ')+'"/></svg>'}
function alerts(){var al=get('al',{}),old=get('alx',[]),ids=Object.keys(al);
var past='<p><b>آرشیو</b></p>'+(old.map(function(o){return '<div class="card"><b>'+esc(o.s)+'</b> در '+num(o.price)+' ریال<br><small>'+new Date(o.at).toLocaleString('fa-IR')+'</small></div>'}).join('')||'<small>خالی است.</small>');
if(!ids.length){$('fbody').innerHTML='<div class="card">هشدار فعالی ندارید. از صفحه‌ی هر نماد ثبت کنید.</div>'+past;return}
getj('/api/list?ids='+ids.join(',')).then(function(d){if(fmode!=='al')return;$('fbody').innerHTML=d.rows.map(function(r){var a=al[r.id];return a?'<div class="card"><b>'+esc(r.s)+'</b> قیمت فعلی '+num(r.last)+'<br>'+(a[0]?'کمتر از '+num(a[0])+' ':'')+(a[1]?'بیشتر از '+num(a[1]):'')+'<br><button class="tag" data-del="'+esc(r.id)+'">حذف</button></div>':''}).join('')+past}).catch(fail('fbody'))}
function star(){$('star').textContent=get('w',[]).indexOf(cur)<0?'☆ افزودن به دیده‌بان':'★ حذف از دیده‌بان'}
function detail(){var id=cur;getj('/api/symbol?id='+id).then(function(d){if(id!==cur)return;var r=d.r,p=r.vol&&r.prev?(r.last-r.prev)/r.prev*100:0;stamp(d.at);$('trades').hidden=!!r.opt;$('holders').hidden=!!r.opt;$('codal').hidden=!!r.opt;if(peersFor!==id){peersFor=id;peers(id,r.sec);extra(id,r.last)}
var pb=r.bc>0?r.bi/r.bc:0,ps=r.sc>0?r.si/r.sc:0,pow=ps?pb/ps:0;
$('info').innerHTML=quote(r,p)+prices(r,p)+optcard(r.opt,r.last)+range(r)+
book(r.ob)+
'<div data-p="p">'+bars(pb*r.close,ps*r.close,pow,((r.bi||0)-(r.si||0))*r.close)+
legal(r)+
'<div class="card"><b>وضعیت نماد</b>'+status(r.tags)+'</div></div>'+
'<div class="card grid" data-p="p">'+[['پایانی',num(r.close)],['دیروز',num(r.prev)],['اولین',num(r.first)],['تعداد',num(r.cnt)],['کمترین',num(r.lo)],['بیشترین',num(r.hi)],['حجم',num(r.vol)],['ارزش',money(r.val)],['EPS',num(r.eps)],['P/E',r.pe?esc(r.pe):'-']].map(function(x){return '<div><small>'+x[0]+'</small> '+x[1]+'</div>'}).join('')+'</div>'}).catch(fail('info'))}
function status(tags){var up=tags.filter(function(k){return FL[k][2]>0}).length,dn=tags.filter(function(k){return FL[k][2]<0}).length;
return gauge(up+dn?up/(up+dn):.5,'فیلترهای مثبت '+num(up)+' ، منفی '+num(dn))+'<div>'+tags.map(function(k){return '<span class="tag '+cls(FL[k][2])+'" style="display:inline-block;border:1px solid var(--ln)">'+FL[k][0]+'</span>'}).join('')+'</div>'}
function side(v,total,count,c){var w=total?v/total*100:0;return '<div>'+num(count)+' نفر<div class="pbar"><i style="width:'+w+'%;background:var(--'+c+')"></i></div>'+num(v)+' (<span class="n">'+w.toFixed(0)+'%</span>)</div>'}
function legal(r){var tb=(+r.bi||0)+(+r.nb||0),ts=(+r.si||0)+(+r.ns||0);
return '<div class="card"><b>خریداران و فروشندگان (سبز: خرید، قرمز: فروش)</b>'+[['حقیقی',r.bi,r.bc,r.si,r.sc],['حقوقی',r.nb,r.nbc,r.ns,r.nsc]].map(function(a){return '<div class="two">'+side(+a[1]||0,tb,a[2],'up')+'<b>'+a[0]+'</b>'+side(+a[3]||0,ts,a[4],'dn')+'</div>'}).join('')+'<div class="line"><span>سرانه خرید حقوقی</span><span>'+money(r.nbc>0?r.nb/r.nbc*r.close:0)+'</span></div><div class="line"><span>سرانه فروش حقوقی</span><span>'+money(r.nsc>0?r.ns/r.nsc*r.close:0)+'</span></div></div>'}
// بازدهی و نمره‌ی تکنیکال از قیمت‌های پایانی
function tech(a){var c=a.map(function(x){return x[3]}),n=c.length,last=c[n-1];
function avg(x){return x.reduce(function(p,q){return p+q},0)/x.length}
var ret=[['هفته',5],['ماه',21],['۳ ماه',63]].filter(function(x){return n>x[1]}).map(function(x){return '<div class="line"><span>بازدهی '+x[0]+'</span>'+per((last/c[n-1-x[1]]-1)*100)+'</div>'}).join('');
var tests=[];if(n>=20)tests.push(['قیمت بالای میانگین ۲۰ روزه',last>avg(c.slice(-20))],['حجم بالاتر از میانگین ۲۰ روزه',a[n-1][4]>avg(a.slice(-20).map(function(x){return x[4]}))]);
if(n>=50)tests.push(['میانگین ۲۰ بالاتر از میانگین ۵۰',avg(c.slice(-20))>avg(c.slice(-50))]);
var rsi=null;if(n>14){var up=0,down=0;for(var i=n-14;i<n;i++){var d=c[i]-c[i-1];if(d>0)up+=d;else down-=d}rsi=up+down?100*up/(up+down):50;tests.push(['RSI بین ۵۰ و ۷۰',rsi>=50&&rsi<=70])}
if(n>21)tests.push(['بازدهی یک‌ماهه مثبت',last>c[n-22]]);
var ok=tests.filter(function(t){return t[1]}).length;
return '<hr>'+ret+(rsi===null?'':'<div class="line"><span>RSI ۱۴ روزه</span>'+num(rsi)+'</div>')+(tests.length?gauge(ok/tests.length,'وضعیت تکنیکال: '+num(ok)+' از '+num(tests.length))+tests.map(function(t){return '<div class="line"><span>'+t[0]+'</span><span class="'+(t[1]?'up':'dn')+'">'+(t[1]?'✓':'✗')+'</span></div>'}).join(''):'')+'<small>این نمره پیشنهاد خرید یا فروش نیست.</small>'}
function form(title,a,b,k){var v=get(k,{})[cur]||['',''];return '<div class="card"><b>'+title+'</b><div class="form"><input type="number" id="'+k+'0" placeholder="'+a+'" value="'+v[0]+'"><input type="number" id="'+k+'1" placeholder="'+b+'" value="'+v[1]+'"><button data-save="'+k+'">ثبت</button></div></div>'}
function clock(){var d=new Date(),o={timeZone:'Asia/Tehran'};
var p=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tehran',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d),g={};p.forEach(function(x){g[x.type]=x.value});
var min=g.hour*60+ +g.minute,open=g.weekday!=='Thu'&&g.weekday!=='Fri'&&min>=540&&min<750;
$('clock').className=open?'open':'';$('clock').textContent='تهران '+d.toLocaleTimeString('fa-IR',o)+' | بازار سهام '+(open?'در ساعت معامله':'خارج از ساعت معامله')}
function quote(r,p){var c=r.close&&r.prev?(r.close-r.prev)/r.prev*100:0;
return '<div class="card quote '+cls(p)+'" data-p="p"><div class="head"><div><b>'+esc(r.n)+'</b><br><small>'+esc(r.s)+' | '+esc(r.sec)+'</small></div><div class="e"><div class="big">'+num(r.last/10)+'</div><small>تومان ('+num(r.last)+' ریال)</small><br>'+per(p)+'</div></div>'+
'<div>پایانی: '+num(r.close)+' ریال '+per(c)+'</div><div class="tiles"><div><b>'+count(r.vol)+'</b>حجم معاملات</div><div><b>'+money(r.val)+'</b>ارزش معاملات</div></div></div>'}
function prices(r,p){var b=r.ob[0],c=r.prev&&r.close?(r.close-r.prev)/r.prev*100:0,cell=function(l,v,x){return '<div><small>'+l+'</small><b>'+num(v)+'</b>'+(x===undefined?'':per(x))+'</div>'};
return '<div class="card prices" data-p="p">'+cell('خرید',b[2])+cell('آخرین معامله',r.last,p)+cell('فروش',b[3])+cell('اولین',r.first)+cell('پایانی',r.close,c)+cell('دیروز',r.prev)+'</div>'}
function range(r){var span=r.max-r.min,pos=function(v){return span>0?Math.max(0,Math.min(100,(v-r.min)/span*100)):0};if(!r.vol||span<=0)return'';
return '<div class="card" data-p="p"><b>بازه‌ی مجاز و نوسان امروز</b><div class="range"><i style="left:'+pos(r.lo)+'%;width:'+(pos(r.hi)-pos(r.lo))+'%"></i><b style="left:'+pos(r.last)+'%"></b></div><div class="ends"><span>'+num(r.min)+'</span><span>'+num(r.max)+'</span></div></div>'}
function bars(pb,ps,pow,flow){var max=Math.max(pb,ps)||1,tile=function(l,v,c){return '<div><small>'+l+'</small><b class="'+c+'">'+money(v)+'</b></div>'};
return '<div class="card"><div class="head"><b>تابلوخوانی حقیقی</b><span>قدرت خریدار <b class="'+(pow>=1?'up':'dn')+'"><span class="n">'+pow.toFixed(2)+'</span></b></span></div><div class="vs"><div><i style="width:'+ps/max*100+'%;background:var(--dn)"></i></div><div><i style="width:'+pb/max*100+'%;background:var(--up)"></i></div></div><div class="trio">'+tile('سرانه خرید',pb,'up')+tile('سرانه فروش',ps,'dn')+tile('ورود پول',flow,cls(flow))+'</div></div>'}
// دفتر سفارش: خرید سمت راست، فروش سمت چپ؛ طول رنگ متناسب با حجم
function book(ob){var max=1,tb=0,ts=0;ob.forEach(function(o){max=Math.max(max,+o[1]||0,+o[4]||0);tb+=+o[1]||0;ts+=+o[4]||0});
var half=function(c,n,v,price){var a='<small>'+num(n)+'</small>',b='<span>'+count(v)+'</span>',p='<span class="price">'+num(price)+'</span>';return '<div class="'+c+'" style="--w:'+(v/max*100||0)+'%">'+(c==='b'?a+b+p:p+b+a)+'</div>'};
var pb=tb+ts?Math.round(tb/(tb+ts)*100):50;
return '<div class="card" data-p="p"><b>سفارش‌ها</b>'+(tb+ts?'<div class="ratio"><div class="b" style="flex:'+pb+'">خرید <span class="n">'+pb+'%</span></div><div class="s" style="flex:'+(100-pb)+'">فروش <span class="n">'+(100-pb)+'%</span></div></div>':'')+'<div class="ob"><div class="h b"><span>تعداد</span><span>حجم</span><span>خرید</span></div><div class="h s"><span>فروش</span><span>حجم</span><span>تعداد</span></div>'+ob.map(function(o){return half('b',o[0],o[1],o[2])+half('s',o[5],o[4],o[3])}).join('')+'</div><div class="head"><small class="up">جمع خرید '+count(tb)+'</small><small class="dn">جمع فروش '+count(ts)+'</small></div></div>'}
function ptabs(v){$('page').setAttribute('data-t',v);chips('ptabs',[['p','قیمت'],['a','هوش مصنوعی'],['c','نمودار و تکنیکال'],['m','ابزار من']],v,ptabs);if(v==='c'&&!$('chart').querySelector('svg'))chart()}
function calc(){var price=+$('kp').value,q=+$('kq').value,b=+$('kb').value/100,sf=+$('ks').value/100;
$('kres').innerHTML=price>0&&q>0&&sf<1?'<div class="line"><span>مبلغ خرید با کارمزد</span><span>'+num(price*q*(1+b))+' ریال</span></div><div class="line"><span>قیمت سربه‌سر</span><span>'+num(Math.ceil(price*(1+b)/(1-sf)))+' ریال</span></div>':''}
function auth(welcome){fetch('/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({initData:E.initData,welcome:welcome})}).then(function(r){return r.json()}).then(function(d){if(d.sent)put('welcomed',1)}).catch(function(){})}
function allowed(ok){if(!ok)return;$('notify').hidden=true;put('allowed',1);if(!get('welcomed',0))auth(true)}
function ask(){try{E.requestWriteAccess(allowed)}catch(e){}}
function start(){if(!E)return;var u=E.initDataUnsafe||{};if(u.user&&u.user.first_name)$('hello').textContent='سلام، '+u.user.first_name;
if((u.user&&u.user.allows_write_to_pm)||get('allowed',0))allowed(true);else{auth(false);$('notify').hidden=false;$('allow').onclick=ask;if(!get('asked',0)){put('asked',1);ask()}}
var id=String(u.start_param||'');if(/^\w+$/.test(id))open(id)}
function share(){var link=APP?APP+'?startapp='+cur:location.origin,url='https://eitaa.com/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('این نماد را در دیده‌بان بورس ببینید');
if(E){try{E.openEitaaLink(url)}catch(e){}}else window.open(url,'_blank','noopener')}
function open(id){cur=id;show('page');ptabs('p');$('info').textContent='در حال دریافت…';$('peers').innerHTML='';$('extra').innerHTML='';$('aisym').innerHTML=aiBox('symbol',id,'خبرهای این نماد');$('trades').hidden=true;$('holders').hidden=true;$('codal').hidden=true;$('codal').innerHTML='<button id="cd">نمایش اطلاعیه‌های کدال</button>';$('holders').innerHTML='<button id="hd">نمایش سهامداران عمده</button>';$('today').innerHTML='<button id="itb">نمودار امروز (۲ دقیقه‌ای)</button>';$('trades').innerHTML='<button id="tx">نمایش ریزمعاملات</button>';peersFor='';$('chart').innerHTML='';
$('my').innerHTML=form('سبد من','تعداد سهم','قیمت خرید (ریال)','pf')+form('هشدار قیمت (فقط وقتی برنامه باز است)','کمتر از','بیشتر از','al')+'<div class="card"><b>یادداشت من</b><textarea id="note">'+esc(get('nt',{})[id]||'')+'</textarea><button id="nsave">ذخیره‌ی یادداشت</button></div>'+
'<div class="card"><b>ماشین‌حساب سربه‌سر</b><div class="form"><input type="number" id="kp" placeholder="قیمت خرید" aria-label="قیمت خرید"><input type="number" id="kq" placeholder="تعداد" aria-label="تعداد"></div><div class="form"><label>کارمزد خرید ٪<input type="number" id="kb" value="0.3712" step="0.001"></label><label>کارمزد فروش ٪<input type="number" id="ks" value="0.88" step="0.001"></label></div><div id="kres"></div><small>نرخ کارمزدها تقریبی است؛ با کارگزاری خود بررسی کنید.</small></div>';
['kp','kq','kb','ks'].forEach(function(k){$(k).oninput=calc});
star();try{E.BackButton.show()}catch(e){}scrollTo(0,0);detail()}
// تشخیص الگوهای شمعی؛ هر کندل: [اولین، بیشترین، کمترین، پایانی]
function shape(c){var o=c[0],h=c[1],l=c[2],x=c[3],r=h-l,b=Math.abs(x-o);return{o:o,h:h,l:l,c:x,r:r,b:b,top:Math.max(o,x),bot:Math.min(o,x),up:h-Math.max(o,x),low:Math.min(o,x)-l,g:x>o,d:x<o}}
function patterns(a){var k=a.filter(function(c){return c[0]>0&&c[1]>0&&c[2]>0&&c[3]>0}).map(shape),out=[],seen={};
var long=function(c){return c.r>0&&c.b>=c.r*.6},small=function(c){return c.r>0&&c.b<=c.r*.3},mid=function(c){return(c.o+c.c)/2};
for(var i=k.length-1;i>=Math.max(7,k.length-5);i--){var p=k[i-2],q=k[i-1],z=k[i],ago=k.length-1-i;
var trend=function(n){return k[i-n].c-k[i-n-5].c},add=function(name,dir,len){if(!seen[name]){seen[name]=1;out.push({name:name,dir:dir,ago:ago,k:k.slice(i-len+1,i+1)})}};
if(z.r>0){
if(z.b>=z.r*.9)add('مارابوزو '+(z.g?'صعودی':'نزولی'),z.g?1:-1,1);
else if(z.b<=z.r*.1)add('دوجی',0,1);
else if(z.low>=z.b*2&&z.up<=z.r*.15){if(trend(1)<0)add('چکش',1,1);else if(trend(1)>0)add('مرد دارآویز',-1,1)}
else if(z.up>=z.b*2&&z.low<=z.r*.15){if(trend(1)>0)add('ستاره‌ی دنباله‌دار',-1,1);else if(trend(1)<0)add('چکش وارونه',1,1)}
else if(small(z)&&z.up>z.b&&z.low>z.b)add('فرفره',0,1)}
if(trend(2)<0&&q.d&&z.g){
if(z.o<=q.c&&z.c>=q.o&&z.b>q.b)add('انگلفینگ صعودی',1,2);
else if(long(q)&&z.top<q.top&&z.bot>q.bot)add('هارامی صعودی',1,2);
else if(long(q)&&z.o<q.c&&z.c>mid(q)&&z.c<q.o)add('الگوی نفوذی',1,2)}
if(trend(2)>0&&q.g&&z.d){
if(z.o>=q.c&&z.c<=q.o&&z.b>q.b)add('انگلفینگ نزولی',-1,2);
else if(long(q)&&z.top<q.top&&z.bot>q.bot)add('هارامی نزولی',-1,2);
else if(long(q)&&z.o>q.c&&z.c<mid(q)&&z.c>q.o)add('ابر سیاه',-1,2)}
if(long(q)&&long(z)){if(q.d&&z.g&&z.o>q.o&&z.l>q.h)add('کیکر صعودی',1,2);if(q.g&&z.d&&z.o<q.o&&z.h<q.l)add('کیکر نزولی',-1,2)}
if(long(p)&&small(q)){
if(trend(3)<0&&p.d&&z.g&&q.top<p.c&&z.c>mid(p))add('ستاره‌ی صبحگاهی',1,3);
if(trend(3)>0&&p.g&&z.d&&q.bot>p.c&&z.c<mid(p))add('ستاره‌ی عصرگاهی',-1,3)}
if([p,q,z].every(function(c){return c.g&&long(c)})&&q.c>p.c&&z.c>q.c&&q.o>p.o&&q.o<=p.c&&z.o>q.o&&z.o<=q.c)add('سه سرباز سفید',1,3);
if([p,q,z].every(function(c){return c.d&&long(c)})&&q.c<p.c&&z.c<q.c&&q.o<p.o&&q.o>=p.c&&z.o<q.o&&z.o>=q.c)add('سه کلاغ سیاه',-1,3);
if(trend(3)<0&&p.d&&long(p)&&q.g&&q.top<p.top&&q.bot>p.bot&&z.g&&z.c>p.o)add('سه‌گانه‌ی داخلی صعودی',1,3);
if(trend(3)>0&&p.g&&long(p)&&q.d&&q.top<p.top&&q.bot>p.bot&&z.d&&z.c<p.o)add('سه‌گانه‌ی داخلی نزولی',-1,3);
if(p.g&&q.g&&z.d&&q.l>p.h&&z.o<q.c&&z.o>q.o&&z.c<q.o&&z.c>p.h)add('گپ تاسوکی صعودی',1,3);
if(p.d&&q.d&&z.g&&q.h<p.l&&z.o>q.c&&z.o<q.o&&z.c>q.o&&z.c<p.l)add('گپ تاسوکی نزولی',-1,3)}
return out}
function mini(k){var hi=Math.max.apply(null,k.map(function(c){return c.h})),lo=Math.min.apply(null,k.map(function(c){return c.l})),y=function(v){return 3+(hi-v)/((hi-lo)||1)*38};
return '<svg class="mini" viewBox="0 0 48 44" aria-hidden="true">'+k.map(function(c,i){var x=24+(i-(k.length-1)/2)*15,col=c.g?'var(--up)':c.d?'var(--dn)':'var(--mut)';
return '<path stroke="'+col+'" d="M'+x+' '+y(c.h)+'V'+y(c.l)+'"/><rect fill="'+col+'" x="'+(x-5)+'" width="10" y="'+y(c.top)+'" height="'+Math.max(1.5,y(c.bot)-y(c.top))+'"/>'}).join('')+'</svg>'}
function candles(a){var f=patterns(a);return '<hr><b>الگوهای شمعی ۵ روز معاملاتی اخیر</b>'+(f.map(function(x){return '<div class="line pat"><span>'+mini(x.k)+x.name+'<br><small>'+(x.ago?num(x.ago)+' روز کاری قبل':'آخرین روز')+'</small></span><span class="'+cls(x.dir)+'">'+(x.dir>0?'صعودی':x.dir<0?'نزولی':'خنثی')+'</span></div>'}).join('')||'<div><small>الگویی دیده نشد.</small></div>')+'<small>تشخیص خودکار از روی قیمت پایانی و تعدیل‌نشده است و پیشنهاد خرید یا فروش نیست.</small>'}
// اندیکاتورها از تاریخچه‌ی روزانه
function ema(a,n){var k=2/(n+1),e=a[0];return a.map(function(v){return e=v*k+e*(1-k)})}
function sar(a){var up=a[1][3]>=a[0][3],s=up?a[0][2]:a[0][1],ep=up?a[0][1]:a[0][2],af=.02;
for(var i=1;i<a.length;i++){var h=a[i][1],l=a[i][2];s+=af*(ep-s);s=up?Math.min(s,a[i-1][2],a[Math.max(0,i-2)][2]):Math.max(s,a[i-1][1],a[Math.max(0,i-2)][1]);
if(up?l<s:h>s){up=!up;s=ep;ep=up?h:l;af=.02}else if(up?h>ep:l<ep){ep=up?h:l;af=Math.min(.2,af+.02)}}return{v:s,up:up}}
function indicators(all){var a=all.filter(function(c){return c[1]>0&&c[2]>0&&c[3]>0}),c=a.map(function(x){return x[3]}),n=c.length;if(n<35)return '<hr><small>برای اندیکاتورها دست‌کم ۳۵ روز سابقه لازم است.</small>';
var last=c[n-1],fast=ema(c,12),slow=ema(c,26),macd=fast.map(function(v,i){return v-slow[i]}),sig=ema(macd,9),m=c.slice(-20),mean=m.reduce(function(x,y){return x+y},0)/20,sd=Math.sqrt(m.reduce(function(x,y){return x+(y-mean)*(y-mean)},0)/20),
w=a.slice(-14),hh=Math.max.apply(null,w.map(function(x){return x[1]})),ll=Math.min.apply(null,w.map(function(x){return x[2]})),st=hh>ll?(last-ll)/(hh-ll)*100:50,p=sar(a),
list=[['MACD (۱۲،۲۶،۹)',macd[n-1]>sig[n-1]?1:-1],['میانگین نمایی ۹ و ۲۱',ema(c,9)[n-1]>ema(c,21)[n-1]?1:-1],['پارابولیک سار',p.up?1:-1],['باند بولینگر'+(last>mean+2*sd?' (بالای باند)':last<mean-2*sd?' (زیر باند)':' (داخل باند)'),last>mean+2*sd?-1:last<mean-2*sd?1:0],['استوکاستیک '+num(st),st>80?-1:st<20?1:0]];
if(n>=50)list.push(['میانگین ۵۰ روزه',last>c.slice(-50).reduce(function(x,y){return x+y},0)/50?1:-1]);
var score=list.reduce(function(x,y){return x+y[1]},0)/list.length,word=function(v){return v>0?'مثبت':v<0?'منفی':'خنثی'};
return '<hr><b>اندیکاتورها</b>'+gauge((score+1)/2,'جمع‌بندی: '+word(score>.25?1:score<-.25?-1:0))+list.map(function(x){return '<div class="line"><span>'+x[0]+'</span><span class="'+cls(x[1])+'">'+word(x[1])+'</span></div>'}).join('')}
// الگوهای نموداری از روی سقف‌ها و کف‌های قیمت پایانی
function shapes(all){var c=all.map(function(x){return x[3]}).filter(function(v){return v>0}),n=c.length,hi=[],lo=[],out=[];
for(var i=3;i<n-3;i++){var w=c.slice(i-3,i+4);if(c[i]===Math.max.apply(null,w)&&c[i]>c[i-1])hi.push(i);if(c[i]===Math.min.apply(null,w)&&c[i]<c[i-1])lo.push(i)}
var near=function(x,y,t){return Math.abs(x/y-1)<=t},last=c[n-1];
function turn(pk,d){var q=pk.slice(-3),end=q[q.length-1];if(q.length<2||n-end>20)return;var v=q.map(function(i){return c[i]});
var neck=function(from){var part=c.slice(from,end+1);return d<0?Math.min.apply(null,part):Math.max.apply(null,part)},name,line;
if(q.length===3&&d*(v[0]-v[1])>v[1]*.03&&d*(v[2]-v[1])>v[1]*.03&&near(v[0],v[2],.04)){name=d<0?'سر و شانه':'سر و شانه‌ی معکوس';line=neck(q[0])}
else if(q.length===3&&near(v[0],v[2],.03)&&near(v[1],v[2],.03)&&near(neck(q[0]),v[2],.04)===false){name=d<0?'سقف سه‌قلو':'کف سه‌قلو';line=neck(q[0])}
else{var a=q[q.length-2];if(end-a<7||!near(c[a],c[end],.03)||near(neck(a),c[end],.04))return;name=d<0?'سقف دوقلو':'کف دوقلو';line=neck(a)}
out.push({name:name,dir:d,done:d<0?last<line:last>line,line:line})}
turn(hi,-1);turn(lo,1);
if(hi.length>1&&lo.length>1){var h1=c[hi[hi.length-2]],h2=c[hi[hi.length-1]],l1=c[lo[lo.length-2]],l2=c[lo[lo.length-1]],dh=h2/h1-1,dl=l2/l1-1,flat=function(v){return Math.abs(v)<.02},name='',dir=0;
if(n-Math.max(hi[hi.length-1],lo[lo.length-1])<=15){
if(flat(dh)&&flat(dl))name='مستطیل';else if(flat(dh)&&dl>0){name='مثلث صعودی';dir=1}else if(flat(dl)&&dh<0){name='مثلث نزولی';dir=-1}
else if(dh<=-.02&&dl>=.02)name='مثلث متقارن';else if(dh>=.02&&dl>dh+.02){name='گوه‌ی صعودی';dir=-1}else if(dl<=-.02&&dh<dl-.02){name='گوه‌ی نزولی';dir=1}
if(name)out.push({name:name,dir:dir})}}
return '<hr><b>الگوهای نموداری</b>'+(out.map(function(x){return '<div class="line"><span>'+x.name+(x.line?'<br><small>'+(x.done?'خط گردن شکسته شده':'در حال شکل‌گیری')+'؛ خط گردن '+num(x.line)+'</small>':'')+'</span><span class="'+cls(x.dir)+'">'+(x.dir>0?'صعودی':x.dir<0?'نزولی':'خنثی')+'</span></div>'}).join('')||'<div><small>الگوی روشنی دیده نشد.</small></div>')+'<small>تشخیص تقریبی روی حدود ۹۰ روز قیمت تعدیل‌نشده؛ پیشنهاد خرید یا فروش نیست.</small>'}
// ژورنال معاملات (روی دستگاه کاربر)
function journal(force){if(!force&&$('jsym'))return;var list=get('jr',[]),total=0,win=0;
list.forEach(function(t){var g=(t.sell-t.buy)*t.q;total+=g;if(g>0)win++});
var field=function(id,label,type){return '<input id="'+id+'" type="'+type+'" placeholder="'+label+'" aria-label="'+label+'">'};
$('fbody').innerHTML='<div class="card"><b>ثبت معامله‌ی بسته‌شده</b><div class="form">'+field('jsym','نماد','text')+field('jq','تعداد','number')+'</div><div class="form">'+field('jb','قیمت خرید (ریال)','number')+field('js','قیمت فروش (ریال)','number')+'</div><div class="form">'+field('jn','دلیل معامله و درسی که گرفتم','text')+'<button id="jadd">ثبت</button></div></div>'+
(list.length?'<div class="card stats">'+stat(num(list.length),'معامله','')+stat('<span class="n">'+Math.round(win/list.length*100)+'%</span>','معامله‌ی سودده','')+'</div><div class="card">جمع سود/زیان بدون کارمزد: <b class="'+cls(total)+'">'+money(total)+'</b></div>':'')+
list.map(function(t,i){var g=(t.sell-t.buy)*t.q;return '<div class="card"><div class="head"><b>'+esc(t.s)+'</b><span class="'+cls(g)+'">'+money(g)+'</span></div><small>'+new Date(t.at).toLocaleDateString('fa-IR')+' | '+num(t.q)+' سهم | '+num(t.buy)+' به '+num(t.sell)+'</small>'+(t.note?'<div>'+esc(t.note)+'</div>':'')+'<button class="tag" data-jdel="'+i+'">حذف</button></div>'}).join('')}
function chart(){var id=cur;$('chart').textContent='…';getj('/api/history?id='+id).then(function(d){if(id!==cur)return;var all=d.v.filter(function(c){return c[3]>0});if(all.length<2){$('chart').textContent='سابقه‌ای نیست.';return}
var v=all.slice(-60),n=v.length,w=300/n,lo=Math.min.apply(null,v.map(function(c){return c[2]||c[3]})),hi=Math.max.apply(null,v.map(function(c){return c[1]||c[3]})),mv=Math.max.apply(null,v.map(function(c){return c[4]||0}))||1;
var y=function(p){return 140-(p-lo)/((hi-lo)||1)*135};
var bars=v.map(function(c,i){var o=c[0]||c[3],cl=c[3],x=i*w,col=cl>=o?'var(--up)':'var(--dn)';return '<path stroke="'+col+'" d="M'+(x+w/2)+' '+y(c[1]||cl)+'V'+y(c[2]||cl)+'"/><rect fill="'+col+'" x="'+(x+w*.15)+'" width="'+w*.7+'" y="'+y(Math.max(o,cl))+'" height="'+Math.max(1,Math.abs(y(o)-y(cl)))+'"/><rect fill="'+col+'" opacity=".4" x="'+(x+w*.15)+'" width="'+w*.7+'" y="'+(190-(c[4]||0)/mv*40)+'" height="'+(c[4]||0)/mv*40+'"/>'}).join('');
var off=all.length-n,ma=v.map(function(_,i){var j=off+i;return j<19?'':(i*w+w/2)+','+y(all.slice(j-19,j+1).reduce(function(a,c){return a+c[3]},0)/20)}).join(' ');
$('chart').innerHTML='<small>نمودار روزانه و حجم، '+num(n)+' روز؛ خط نارنجی: میانگین ۲۰ روزه. بالاترین '+num(hi)+'، پایین‌ترین '+num(lo)+'</small><svg viewBox="0 0 300 190" preserveAspectRatio="none">'+bars+'<polyline fill="none" stroke="#e8952f" stroke-width="1.5" points="'+ma+'"/></svg>'+candles(all)+shapes(all)+tech(all)+indicators(all)}).catch(fail('chart'))}
function banner(){$('alerts').innerHTML=get('alx',[]).filter(function(o){return !o.seen}).map(function(o){return '<div class="card">🔔 <b>'+esc(o.s)+'</b> به قیمت هشدار رسید: '+num(o.price)+' <button class="tag" data-seen="'+o.at+'">دیدم</button></div>'}).join('')}
function check(){banner();var ids=Object.keys(get('al',{}));if(!ids.length)return;
getj('/api/list?ids='+ids.join(',')).then(function(d){var al=get('al',{}),old=get('alx',[]),hit=0;d.rows.forEach(function(r){var a=al[r.id];if(a&&((a[0]&&r.last<=a[0])||(a[1]&&r.last>=a[1]))){old.unshift({s:r.s,price:r.last,at:Date.now()+hit});delete al[r.id];hit++}});
if(hit){put('al',al);put('alx',old.slice(0,30));banner();try{E.HapticFeedback.notificationOccurred('success')}catch(e){}}}).catch(function(){})}
document.body.addEventListener('click',function(e){var x=e.target.closest('#jadd,[data-jdel],[data-open],#xback,[data-coin],[data-id],[data-sec],[data-go],[data-save],[data-del],[data-seen],#back,#star,#share,#tx,#hd,#itb,#cd,[data-ai],#nsave,#eye,#gear,#dby');if(!x)return;var d=x.dataset;
if(x.id==='jadd'){var t1={s:$('jsym').value.trim(),q:+$('jq').value,buy:+$('jb').value,sell:+$('js').value,note:$('jn').value.trim(),at:Date.now()};if(!(t1.s&&t1.q>0&&t1.buy>0&&t1.sell>0)){x.textContent='همه را پر کنید';return}var jr=get('jr',[]);jr.unshift(t1);put('jr',jr);journal(true)}
else if(d.jdel){if(x.textContent!=='مطمئنید؟'){x.textContent='مطمئنید؟';return}var jl=get('jr',[]);jl.splice(+d.jdel,1);put('jr',jl);journal(true)}

else if(d.open){xsel=d.open;xy=window.scrollY;try{E.BackButton.show()}catch(e){}coinlist();scrollTo(0,0)}
else if(x.id==='xback')closecoin();
else if(d.coin){var cw=get('cw',[]),ci=cw.indexOf(d.coin);if(ci<0)cw.push(d.coin);else cw.splice(ci,1);put('cw',cw);coinlist()}
else if(d.id)open(d.id);else if(d.go)go(d.go);else if(d.sec){sec=d.sec;t='stock';flt='';$('q').value='';go('symbols')}
else if(d.del){var al=get('al',{});delete al[d.del];put('al',al);folio()}
else if(d.seen){put('alx',get('alx',[]).map(function(o){if(o.at==d.seen)o.seen=1;return o}));banner()}
else if(d.save){var k=d.save,o=get(k,{}),a=+$(k+'0').value,b=+$(k+'1').value;if(k==='pf'?a>0&&b>0:a>0||b>0)o[cur]=[a||'',b||''];else delete o[cur];put(k,o);x.textContent='ثبت شد';check()}
else if(x.id==='back')go(tab);else if(x.id==='share')share();else if(x.id==='tx')trades();else if(x.id==='hd')holders();else if(x.id==='cd')codal();else if(x.getAttribute('data-ai'))askai(x.getAttribute('data-ai'));else if(x.id==='itb')today();else if(x.id==='gear'){$('settings').hidden=!$('settings').hidden;scrollTo(0,0)}else if(x.id==='dby'){dby=dby==='sec'?'s':'sec';folio()}else if(x.id==='eye'){put('hide',get('hide',0)?0:1);hideValues()}
else if(x.id==='nsave'){var nt=get('nt',{}),v=$('note').value.trim();if(v)nt[cur]=v;else delete nt[cur];put('nt',nt);x.textContent='ذخیره شد'}else{var w=get('w',[]),i=w.indexOf(cur);if(i<0)w.push(cur);else w.splice(i,1);put('w',w);star()}});
try{E.BackButton.onClick(function(){if(xsel&&!cur)closecoin();else go(tab)})}catch(e){}
document.body.addEventListener('keydown',function(e){if(e.key==='Enter'&&e.target.dataset.open)e.target.click()});
$('cq').oninput=function(){clearTimeout(timer);timer=setTimeout(compare,400)};$('csec').onchange=function(){csec=this.value;$('cq').value='';this.blur();compare()};
$('q').oninput=function(){clearTimeout(timer);timer=setTimeout(list,300)};
setInterval(function(){if(!document.hidden){load();check()}},15000);
$('xq').oninput=coinlist;$('imeq').oninput=imedraw;$('xref').onclick=function(){autoAt=0;cglobal(true);crypto()};$('stheme').value=get('theme','auto');$('stheme').onchange=function(){put('theme',this.value);theme()};
$('sstart').value=get('start','market');$('sstart').onchange=function(){put('start',this.value)};
tab=get('start','market');theme();clock();setInterval(clock,1000);show(tab);draw();load();check();start();
</script></body></html>`;
