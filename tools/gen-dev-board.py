#!/usr/bin/env python3
"""Generate mocks/developer-board.html: every story in build order, filterable,
with a copy-prompt button. Offline and self-contained. Run with: make board
"""
import json
from pathlib import Path

from plan import load, readiness

ROOT = Path(__file__).resolve().parent.parent
STORIES, BY = load()
cards = []
for st in STORIES:
    state, waiting = readiness(st, STORIES, BY)
    cards.append({
        "tier": st.tier, "key": st.key, "module": st.module["name"], "feature": st.feature["name"],
        "slug": st.slug, "title": st.title, "p": st.priority, "state": state, "reason": ", ".join(waiting),
        "demo": st.demo_path.replace("mocks/", ""), "prompt": f"/plan-story {st.key}",
    })

tiers = sorted({c["tier"] for c in cards})
counts = {k: sum(c["state"] == k for c in cards) for k in ("BUILT", "READY", "BLOCKED")}

page = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Developer board · Parlour booking platform</title>
<style>
:root{--bg:#fbf7f4;--ink:#2a1a26;--soft:#6e5a66;--line:#e7d9d6;--card:#fff;--plum:#5b2a4e;
--ready:#1f7a4d;--blocked:#a3361f;--built:#5b2a4e;--chip:#f2e6e9;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#1c1419;--ink:#f3e9ee;--soft:#b9a5b0;--line:#3a2b34;
--card:#251b21;--plum:#e3a6c9;--ready:#6fd3a0;--blocked:#f08a72;--built:#e3a6c9;--chip:#33242d;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);
font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{padding:28px 20px 12px;max-width:1100px;margin:auto}
h1{font:600 28px/1.2 "Iowan Old Style",Palatino,Georgia,serif;margin:0 0 4px;color:var(--plum)}
.sub{color:var(--soft);margin:0}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;max-width:1100px;margin:auto;padding:8px 20px 16px}
.bar button{border:1px solid var(--line);background:var(--card);color:var(--ink);padding:6px 12px;border-radius:999px;cursor:pointer;font:inherit}
.bar button[aria-pressed=true]{background:var(--plum);color:var(--bg);border-color:var(--plum)}
.bar input{flex:1;min-width:180px;padding:7px 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit}
main{max-width:1100px;margin:auto;padding:0 20px 40px}
section h2{font:600 18px/1.3 "Iowan Old Style",Palatino,Georgia,serif;margin:24px 0 8px;border-bottom:1px solid var(--line);padding-bottom:6px}
ul{list-style:none;margin:0;padding:0;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
li{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--c);border-radius:6px;padding:10px 12px}
li[data-state=READY]{--c:var(--ready)}li[data-state=BLOCKED]{--c:var(--blocked)}li[data-state=BUILT]{--c:var(--built)}
.t{font-weight:600}.t a{color:inherit;text-decoration:none}.t a:hover{text-decoration:underline}.m{color:var(--soft);font-size:13px}.r{color:var(--blocked);font-size:13px;margin-top:4px}
.row{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}
.chip{background:var(--chip);border-radius:4px;padding:1px 7px;font-size:12px}
.copy{margin-left:auto;font:inherit;font-size:13px;border:1px solid var(--line);background:transparent;color:var(--plum);border-radius:6px;padding:3px 8px;cursor:pointer}
button:focus-visible,input:focus-visible{outline:2px solid var(--plum);outline-offset:2px}
</style></head><body>
<header><h1>Developer board</h1>
<p class="sub">__TOTAL__ stories in build order · __BUILT__ built · __READY__ ready · __BLOCKED__ blocked. Regenerate with <code>make board</code>.</p></header>
<div class="bar" role="toolbar" aria-label="Filter stories">
<button aria-pressed="true" data-f="ALL">All</button><button aria-pressed="false" data-f="READY">Ready to start</button>
<button aria-pressed="false" data-f="BLOCKED">Blocked</button><button aria-pressed="false" data-f="BUILT">Built</button>
<input type="search" placeholder="Search stories" aria-label="Search stories"></div>
<main id="m"></main>
<script>
const cards=__DATA__, tiers=__TIERS__;let f="ALL",q="";
const esc=s=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function draw(){document.getElementById("m").innerHTML=tiers.map(t=>{
const cs=cards.filter(c=>c.tier===t&&(f==="ALL"||c.state===f)&&(c.key+c.title+c.slug+c.module+c.feature).toLowerCase().includes(q));
if(!cs.length)return"";return`<section><h2>${t}</h2><ul>${cs.map(c=>`<li data-state="${c.state}">
<div class="t"><a href="${c.demo}">${c.key} · ${esc(c.title)}</a></div><div class="m">${esc(c.module)} → ${esc(c.feature)}</div>
${c.reason?`<div class="r">Waiting on ${esc(c.reason)}</div>`:""}
<div class="row"><span class="chip">${c.p}</span><span class="chip">${c.state.toLowerCase()}</span>
<button class="copy" data-p="${esc(c.prompt)}">Copy prompt</button></div></li>`).join("")}</ul></section>`}).join("")||"<p>No stories match. Clear the search or pick another filter.</p>"}
document.querySelectorAll(".bar button").forEach(b=>b.onclick=()=>{f=b.dataset.f;
document.querySelectorAll(".bar button").forEach(x=>x.setAttribute("aria-pressed",x===b));draw()});
document.querySelector(".bar input").oninput=e=>{q=e.target.value.toLowerCase();draw()};
document.getElementById("m").onclick=e=>{const b=e.target.closest(".copy");if(!b)return;
navigator.clipboard.writeText(b.dataset.p).then(()=>{b.textContent="Copied";setTimeout(()=>b.textContent="Copy prompt",1200)})};
draw();
</script></body></html>"""

page = (page.replace("__DATA__", json.dumps(cards)).replace("__TIERS__", json.dumps(tiers))
        .replace("__TOTAL__", str(len(cards))).replace("__BUILT__", str(counts["BUILT"]))
        .replace("__READY__", str(counts["READY"])).replace("__BLOCKED__", str(counts["BLOCKED"])))
(ROOT / "mocks" / "developer-board.html").write_text(page)
print(f"Wrote mocks/developer-board.html ({len(cards)} stories)")
