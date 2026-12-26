// دیده‌بان بورس - برنامک ایتا (ورسل - فایل api/app.js)
export const config = { runtime: "edge", regions: ["fra1"] };

const API = "https://cdn.tsetmc.com/api";
const MW = API + "/ClosingPrice/GetMarketWatch?market=0&industrialGroup=" +
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n, i) => "&paperTypes%5B" + i + "%5D=" + n).join("") +
    "&showTraded=false&withBestLimits=false&hEven=0&RefID=0";
const TTL = 10000; // کش بازار: ۱۰ ثانیه

const TYPES = { stock: [300, 303, 309, 313], fund: [305, 315, 380], option: [311, 312, 320, 321], bond: [200, 201, 208, 301, 306, 706] };
const norm = (s) => String(s || "").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ").trim();

let cache = null, pending = null;
// سقف زمانی، حتی اگر AbortController در لبه نباشد
function get(url) {
    const req = fetch(url, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json" } })
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return Promise.race([req, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 15000))]);
}
function slim(x) {
    const ob = (x.blDs || []).slice().sort((a, b) => a.n - b.n).map((r) => [r.zmd, r.qmd, r.pmd, r.pmo, r.qmo, r.zmo]);
    return {
        id: x.insCode, s: norm(x.lva), n: norm(x.lvc), y: x.yVal,
        last: x.pdv, close: x.pcl, prev: x.py, first: x.pf, lo: x.pmn, hi: x.pmx, min: x.pMin, max: x.pMax,
        vol: x.qtj, val: x.qtc, cnt: x.ztt, eps: x.eps, pe: x.pe, ob,
    };
}
async function market() {
    if (cache && Date.now() - cache.at < TTL) return cache;
    if (!pending) pending = get(MW).then((d) => {
        const rows = (d.marketwatch || []).map(slim);
        if (!rows.length) throw new Error("پاسخ خالی");
        cache = { at: Date.now(), rows, map: new Map(rows.map((r) => [r.id, r])) };
        return cache;
    }).finally(() => { pending = null; });
    try { return await pending; } catch (e) { if (cache) return cache; throw e; }
}

const pct = (a, b) => (a && b ? ((a - b) / b) * 100 : 0);
const brief = (r) => ({ id: r.id, s: r.s, n: r.n, last: r.last, p: r.vol ? pct(r.last, r.prev) : 0, val: r.val });

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json;charset=utf-8", "cache-control": "no-store" } });

export default function handler(request) {
    return handleRequest(request);
}

async function handleRequest(request) {
    const u = new URL(request.url), q = (k) => u.searchParams.get(k) || "";
    try {
        if (u.pathname === "/api/list") {
            const m = await market();
            let rows;
            if (q("ids")) rows = q("ids").split(",").slice(0, 100).map((i) => m.map.get(i)).filter(Boolean);
            else {
                const text = norm(q("q")), types = TYPES[q("t")] || TYPES.stock;
                rows = text
                    ? m.rows.filter((r) => r.s.includes(text) || r.n.includes(text)).sort((a, b) => (b.s === text) - (a.s === text) || b.val - a.val)
                    : m.rows.filter((r) => types.includes(r.y) && r.vol);
                const by = q("sort");
                if (!text) rows.sort(by === "up" ? (a, b) => pct(b.last, b.prev) - pct(a.last, a.prev)
                    : by === "down" ? (a, b) => pct(a.last, a.prev) - pct(b.last, b.prev) : (a, b) => b.val - a.val);
            }
            return json({ at: m.at, total: rows.length, rows: rows.slice(0, 100).map(brief) });
        }
        if (u.pathname === "/api/symbol") {
            const m = await market(), r = m.map.get(q("id"));
            if (!r) return json({ error: "not_found" }, 404);
            let ob = r.ob;
            try {
                const d = await get(API + "/BestLimits/" + r.id);
                ob = (d.bestLimits || []).sort((a, b) => a.number - b.number).map((x) => [x.zOrdMeDem, x.qTitMeDem, x.pMeDem, x.pMeOf, x.qTitMeOf, x.zOrdMeOf]);
            } catch (e) { }
            return json({ at: m.at, r: Object.assign({}, r, { ob }) });
        }
        if (u.pathname === "/api/history") {
            if (!/^\d{5,20}$/.test(q("id"))) return json({ error: "bad_id" }, 400);
            const d = await get(API + "/ClosingPrice/GetClosingPriceDailyList/" + q("id") + "/0");
            return json({ v: (d.closingPriceDaily || []).slice(0, 90).map((x) => x.pClosing).reverse() });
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
<div class="bar" id="types"></div><div class="bar" id="sorts"></div>
<div class="mut" id="at"></div><div id="list">در حال دریافت بازار…</div>
</div>
<div id="page" hidden></div>
<script>
var E=window.Eitaa&&window.Eitaa.WebApp;try{E.ready();E.expand()}catch(e){}
var t='stock',sort='val',cur='',timer;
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
chips('sorts',[['val','بیشترین ارزش'],['up','بیشترین رشد'],['down','بیشترین افت']],sort,function(v){sort=v})}
var seq=0;
function load(){
var my=++seq,q=$('q').value.trim(),u='/api/list?t='+t+'&sort='+sort+'&q='+encodeURIComponent(q);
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
h+='<table><tr><th>تعداد</th><th>حجم</th><th class="up">خرید</th><th class="dn">فروش</th><th>حجم</th><th>تعداد</th></tr>'+r.ob.map(function(o){return '<tr>'+o.map(function(v){return '<td>'+num(v)+'</td>'}).join('')+'</tr>'}).join('')+'</table><div id="chart">'+($('chart')?$('chart').innerHTML:'')+'</div>';
$('page').innerHTML=h;
$('back').onclick=close;
$('star').onclick=function(){var w=watch(),i=w.indexOf(id);if(i<0)w.push(id);else w.splice(i,1);try{localStorage.setItem('w',JSON.stringify(w))}catch(e){}detail()};
if(hist)chart(id)}).catch(function(e){if(hist)$('page').innerHTML='داده دریافت نشد: '+esc(e.message)})}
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
