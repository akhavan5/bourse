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
    return { id: String(x.id), s: norm(x.l18), n: norm(x.l30), fund: String(x.cs || "").includes("صندوق"), last: x.pl, prev: x.py, vol: x.tvol, val: x.tval, x };
}
function full(r) {
    const x = r.x;
    return {
        id: r.id, s: r.s, n: r.n, last: r.last, prev: r.prev, vol: r.vol, val: r.val,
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
const brief = (r) => ({ id: r.id, s: r.s, n: r.n, last: r.last, p: r.vol ? pct(r.last, r.prev) : 0, val: r.val });
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json;charset=utf-8", "cache-control": "no-store" } });

export default function handler(request) {
    const u = new URL(request.url);
    if (u.searchParams.has("__path")) {
        u.pathname = "/" + u.searchParams.get("__path");
        u.searchParams.delete("__path");
    }
    return handleRequest(new Request(u));
}

async function handleRequest(request) {
    const u = new URL(request.url), q = (k) => u.searchParams.get(k) || "";
    try {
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
            const by = q("sort");
            if (!text) rows.sort(by === "up" ? (a, b) => pct(b.last, b.prev) - pct(a.last, a.prev)
                : by === "down" ? (a, b) => pct(a.last, a.prev) - pct(b.last, b.prev) : (a, b) => b.val - a.val);
            return json({ at: m.at, total: rows.length, rows: rows.slice(0, 100).map(brief) });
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
    return new Response(HTML, { headers: { "content-type": "text/html;charset=utf-8" } });
}

const HTML = String.raw`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>دیده‌بان بورس</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/vazirmatn@33.0.3/Vazirmatn-font-face.css">
<script src="https://developer.eitaa.com/eitaa-web-app.js"></script>
<style>
:root{--bg:#eef2f4;--pn:#fff;--ink:#10232e;--mut:#647782;--ln:#d5dfe4;--up:#07845a;--dn:#c73535;--ac:#135e78}
@media(prefers-color-scheme:dark){:root{--bg:#0d181f;--pn:#14242d;--ink:#e8f0f3;--mut:#8fa3ad;--ln:#263a45;--up:#3fc48f;--dn:#ff7575;--ac:#58b4d1;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0 auto;max-width:640px;background:var(--bg);color:var(--ink);font:15px/1.8 Vazirmatn,Tahoma,sans-serif;padding:12px}
input,button{font:inherit;color:inherit;border:1px solid var(--ln);background:var(--pn);border-radius:10px;padding:8px 12px}
input{width:100%}button.on{background:var(--ac);border-color:var(--ac);color:#fff}
.bar{display:flex;gap:6px;overflow-x:auto;margin-top:8px}.bar button{white-space:nowrap}
.row{display:flex;justify-content:space-between;gap:10px;padding:10px 4px;border-bottom:1px solid var(--ln);cursor:pointer}
.row small,.mut{color:var(--mut);font-size:12px}.row .e{text-align:left}
.n{direction:ltr;unicode-bidi:isolate;display:inline-block}.up{color:var(--up)}.dn{color:var(--dn)}
.big{font-size:32px;font-weight:800}
.range{position:relative;height:8px;background:var(--ln);border-radius:4px;margin:14px 0 4px;direction:ltr}
.range i{position:absolute;top:0;height:8px;background:var(--ac);border-radius:4px}
.range b{position:absolute;top:-5px;width:4px;height:18px;margin-left:-2px;background:var(--ink)}
.ends{display:flex;justify-content:space-between;direction:ltr;font-size:12px;color:var(--mut)}
table{width:100%;border-collapse:collapse;background:var(--pn);font-size:13px;text-align:center;margin-top:12px}
td,th{padding:5px 2px;border-bottom:1px solid var(--ln)}
dl{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px}dl div{display:flex;justify-content:space-between;border-bottom:1px solid var(--ln)}dt,dd{margin:0}dt{color:var(--mut)}
svg{width:100%;height:120px;direction:ltr}
</style></head><body>
<div id="home">
<input id="q" type="search" placeholder="نام نماد یا شرکت" aria-label="جستجوی نماد">
<div class="bar" id="types"></div><div class="bar" id="filters"></div><div class="bar" id="sorts"></div>
<div class="mut" id="at"></div><div id="list">در حال دریافت بازار…</div>
</div>
<div id="page" hidden></div>
<script>
var E=window.Eitaa&&window.Eitaa.WebApp;try{E.ready();E.expand()}catch(e){}
var t='stock',sort='val',flt='',cur='',timer;
function $(i){return document.getElementById(i)}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function num(x){return '<span class="n">'+Number(x||0).toLocaleString('fa-IR')+'</span>'}
function money(x){return x>=1e10?num(Math.round(x/1e10))+' میلیارد تومان':num(Math.round(x/1e7))+' میلیون تومان'}
function per(p){return '<span class="n '+(p>0?'up':p<0?'dn':'')+'">'+(p>0?'+':'')+p.toFixed(2)+'%</span>'}
function watch(){try{return JSON.parse(localStorage.getItem('w'))||[]}catch(e){return[]}}
function getj(u){return fetch(u).then(function(r){return r.text().then(function(x){try{return JSON.parse(x)}catch(e){throw new Error(r.status+' '+x.slice(0,200))}})}).then(function(d){if(d.error)throw new Error(d.error);return d})}
function time(a){return 'دریافت: '+new Date(a).toLocaleTimeString('fa-IR')}
function chips(id,items,val,set){var b=$(id);b.innerHTML='';items.forEach(function(x){var e=document.createElement('button');e.textContent=x[1];if(x[0]===val)e.className='on';e.onclick=function(){set(x[0]);draw();load()};b.appendChild(e)})}
function draw(){
chips('types',[['stock','سهام'],['fund','صندوق'],['option','اختیار'],['bond','اوراق'],['w','دیده‌بان من']],t,function(v){t=v});
chips('filters',[['','همه'],['qbuy','صف خرید'],['qsell','صف فروش'],['nearq','نزدیک صف خرید'],['power','خریدار قوی'],['spower','فروشنده قوی'],['bigbuy','سرانه خرید بالا'],['money','ورود پول حقیقی'],['outmoney','خروج پول حقیقی'],['demand','تقاضای سنگین'],['volume','حجم بالا'],['turn','آخرین مثبت، پایانی منفی'],['gap','آخرین بالای پایانی'],['rebound','برگشت از کف'],['value','P/E پایین']],flt,function(v){flt=v});
chips('sorts',[['val','بیشترین ارزش'],['up','بیشترین رشد'],['down','بیشترین افت']],sort,function(v){sort=v})}
var seq=0;
function load(){
var my=++seq,q=$('q').value.trim(),u='/api/list?t='+t+'&sort='+sort+'&f='+flt+'&q='+encodeURIComponent(q);
if(t==='w'&&!q){if(!watch().length){$('list').textContent='دیده‌بان خالی است. نمادی را باز کنید و «افزودن به دیده‌بان» را بزنید.';return}u='/api/list?ids='+watch().join(',')}
getj(u).then(function(d){if(my!==seq)return;$('at').textContent=time(d.at);
$('list').innerHTML=d.rows.map(function(r){return '<div class="row" data-id="'+esc(r.id)+'"><div><b>'+esc(r.s)+'</b><br><small>'+esc(r.n)+'</small></div><div class="e">'+num(r.last)+' '+per(r.p)+'<br><small>'+money(r.val/1)+'</small></div></div>'}).join('')||'نمادی پیدا نشد.'
}).catch(function(e){$('list').textContent='داده دریافت نشد: '+e.message})}
function detail(hist){
var id=cur;
getj('/api/symbol?id='+id).then(function(d){if(id!==cur)return;var r=d.r,p=r.vol?(r.last-r.prev)/r.prev*100:0,on=watch().indexOf(id)>=0;
var span=r.max-r.min,pos=function(v){return span>0?Math.max(0,Math.min(100,(v-r.min)/span*100)):0};
var h='<button id="back">بازگشت</button> <button id="star">'+(on?'حذف از دیده‌بان':'افزودن به دیده‌بان')+'</button><h2>'+esc(r.s)+'<br><span class="mut">'+esc(r.n)+'</span></h2><div class="big">'+num(r.last)+' '+per(p)+'</div><div class="mut">ریال. '+time(d.at)+'</div>';
if(r.vol)h+='<div class="range"><i style="left:'+pos(r.lo)+'%;width:'+(pos(r.hi)-pos(r.lo))+'%"></i><b style="left:'+pos(r.last)+'%"></b></div><div class="ends"><span>'+num(r.min)+'</span><span>بازه مجاز و نوسان امروز</span><span>'+num(r.max)+'</span></div>';
h+='<dl>'+[['پایانی',num(r.close)],['دیروز',num(r.prev)],['اولین',num(r.first)],['تعداد',num(r.cnt)],['کمترین',num(r.lo)],['بیشترین',num(r.hi)],['حجم',num(r.vol)],['ارزش',money(r.val)],['EPS',num(r.eps)],['P/E',r.pe?esc(r.pe):'-']].map(function(x){return '<div><dt>'+x[0]+'</dt><dd>'+x[1]+'</dd></div>'}).join('')+'</dl>';
h+='<table><tr><th>تعداد</th><th>حجم</th><th class="up">خرید</th><th class="dn">فروش</th><th>حجم</th><th>تعداد</th></tr>'+r.ob.map(function(o){return '<tr>'+o.map(function(v){return '<td>'+num(v)+'</td>'}).join('')+'</tr>'}).join('')+'</table><div id="chart">'+($('chart')?$('chart').innerHTML:'<button id="cb">نمایش نمودار</button>')+'</div>';
$('page').innerHTML=h;
$('back').onclick=close;
$('star').onclick=function(){var w=watch(),i=w.indexOf(id);if(i<0)w.push(id);else w.splice(i,1);try{localStorage.setItem('w',JSON.stringify(w))}catch(e){}detail()};
var c=$('cb');if(c)c.onclick=function(){c.disabled=true;chart(id)}}).catch(function(e){if(hist)$('page').innerHTML='داده دریافت نشد: '+esc(e.message)})}
function chart(id){getj('/api/history?id='+id).then(function(d){var v=d.v.filter(Boolean);if(id!==cur||v.length<2)return;
var a=Math.min.apply(null,v),b=Math.max.apply(null,v),pts=v.map(function(y,i){return (i/(v.length-1)*300).toFixed(1)+','+(110-(y-a)/((b-a)||1)*100).toFixed(1)}).join(' ');
$('chart').innerHTML='<p class="mut">قیمت پایانی '+num(v.length)+' روز معاملاتی اخیر</p><svg viewBox="0 0 300 120" preserveAspectRatio="none"><polyline fill="none" stroke="var(--ac)" stroke-width="2" points="'+pts+'"/></svg>'}).catch(function(){})}
function open(id){cur=id;$('home').hidden=true;$('page').hidden=false;$('page').textContent='در حال دریافت…';try{E.BackButton.show()}catch(e){}scrollTo(0,0);detail(true)}
function close(){cur='';$('page').hidden=true;$('page').innerHTML='';$('home').hidden=false;try{E.BackButton.hide()}catch(e){}load()}
try{E.BackButton.onClick(close)}catch(e){}
$('list').onclick=function(e){var r=e.target.closest('.row');if(r)open(r.dataset.id)};
$('q').oninput=function(){clearTimeout(timer);timer=setTimeout(load,300)};
setInterval(function(){if(!document.hidden){if(cur)detail();else load()}},15000);
draw();load();
</script></body></html>`;
