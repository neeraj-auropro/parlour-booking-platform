#!/usr/bin/env python3
"""Generate mocks/stories/{KEY}-{slug}.html: one self-contained, offline demo page per story.

Each page shows where the story sits in the flow, steps through every acceptance
scenario (Given → When → Then), lists the traps, previews the prototype screen, and
carries the verification checklist with a copy-as-markdown button for the PR.
Run with: make demos
"""
import html
import json
import re

from plan import PROCESS_CHECKS, ROOT, STANDARD_CHECKS, load

STORIES, BY = load()
OUT = ROOT / "mocks" / "stories"
STEP = re.compile(r"^(Given|When|Then|And|But)\b\s*(.*)$")


def steps(gherkin):
    out = []
    for line in gherkin.splitlines():
        line = line.strip()
        if not line:
            continue
        m = STEP.match(line)
        if m:
            out.append({"k": m.group(1), "t": m.group(2).rstrip(",")})
        elif out:
            out[-1]["t"] += " " + line.rstrip(",")
    return out


def checklist(st):
    groups = [("Acceptance criteria", [f"{i} proved by a named test" for i, _ in st.ac])]
    if st.traps:
        groups.append(("Verification traps", [f"{i} {t}" for i, t in st.traps]))
    for k in st.kind:
        groups.append((f"Standard checks — {k}", STANDARD_CHECKS[k]))
    groups.append(("Process", PROCESS_CHECKS))
    return groups


def chip(slug, cls):
    o = BY[slug]
    return f'<a class="node {cls}" href="{o.key}-{o.slug}.html"><b>{o.key}</b><span>{html.escape(o.title)}</span></a>'


CSS = """
:root{--bg:#fbf6f3;--surface:#fff;--ink:#2b1726;--soft:#6f5867;--line:#ead9d8;--plum:#5a2149;
--kum:#9e2a3a;--turm:#b9781a;--ok:#1f7a4d;--tint:#f5e7ea;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#1b1218;--surface:#241820;--ink:#f4e8ee;--soft:#bba5b2;
--line:#3a2a33;--plum:#e2a4c8;--kum:#f08898;--turm:#e6b45e;--ok:#72d3a2;--tint:#2f2029;color-scheme:dark}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--plum)}.wrap{max-width:980px;margin:auto;padding:24px 20px 64px}
.crumbs{font-size:14px;color:var(--soft);display:flex;gap:6px;flex-wrap:wrap}
.crumbs a{color:var(--soft)}
h1{font:600 clamp(26px,4.5vw,38px)/1.15 "Iowan Old Style",Palatino,"Palatino Linotype",Georgia,serif;margin:10px 0 6px;color:var(--plum)}
h2{font:600 21px/1.3 "Iowan Old Style",Palatino,Georgia,serif;margin:40px 0 12px}
.meta{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 18px}
.tag{border:1px solid var(--line);border-radius:6px;padding:2px 8px;font-size:13px;background:var(--surface)}
.tag.key{background:var(--plum);color:var(--bg);border-color:var(--plum);font-weight:600}
.story{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:16px 18px;max-width:70ch}
.story p{margin:4px 0}.story b{color:var(--kum)}
.tools{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
button,.btn{font:inherit;font-size:14px;border:1px solid var(--line);background:var(--surface);color:var(--ink);
border-radius:8px;padding:7px 12px;cursor:pointer;text-decoration:none;min-height:40px;display:inline-flex;align-items:center}
button.primary{background:var(--plum);border-color:var(--plum);color:var(--bg)}
button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--turm);outline-offset:2px}
.flow{display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:10px;align-items:center}
.col{display:flex;flex-direction:column;gap:8px}.col h3{font-size:13px;color:var(--soft);margin:0 0 2px;font-weight:600}
.arrow{color:var(--soft);font-size:22px}
.node{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:8px;padding:8px 10px;
background:var(--surface);text-decoration:none;color:var(--ink);font-size:14px}
.node b{font-size:12px;color:var(--soft)}.node.me{border:2px solid var(--plum)}.node.me b{color:var(--plum)}
.empty{font-size:14px;color:var(--soft)}
@media (max-width:640px){.flow{grid-template-columns:1fr}.arrow{transform:rotate(90deg);justify-self:center}}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.tabs button[aria-selected=true]{background:var(--plum);color:var(--bg);border-color:var(--plum)}
.stage{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:18px}
ol.steps{list-style:none;margin:0;padding:0;display:grid;gap:10px}
ol.steps li{display:grid;grid-template-columns:72px 1fr;gap:12px;padding:12px;border-radius:8px;border:1px solid transparent;
opacity:.35;transition:opacity .25s,background .25s}
ol.steps li.seen{opacity:1}ol.steps li.now{opacity:1;background:var(--tint);border-color:var(--line)}
ol.steps .k{font-weight:700;font-size:14px;color:var(--kum)}
ol.steps li[data-k=Then] .k,ol.steps li[data-k=And].then .k{color:var(--ok)}
.nav{display:flex;gap:8px;margin-top:14px;align-items:center;flex-wrap:wrap}.nav .count{margin-left:auto;color:var(--soft);font-size:14px}
@media (prefers-reduced-motion:reduce){ol.steps li{transition:none}}
ul.traps{margin:0;padding-left:20px}ul.traps li{margin:6px 0;max-width:72ch}
.frame{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface)}
.frame iframe{display:block;width:100%;height:560px;border:0}
.frame p{margin:0;padding:10px 14px;border-top:1px solid var(--line);font-size:14px;color:var(--soft)}
.check h3{font-size:15px;margin:18px 0 6px}
.check label{display:flex;gap:10px;align-items:flex-start;padding:6px 0;max-width:80ch;cursor:pointer}
.check input{width:20px;height:20px;margin-top:2px;accent-color:var(--plum);flex:none}
.bar{height:8px;background:var(--tint);border-radius:99px;overflow:hidden;margin:8px 0}
.bar i{display:block;height:100%;width:0;background:var(--ok);transition:width .2s}
.note{font-size:14px;color:var(--soft);max-width:72ch}
"""

JS = """
const D=__DATA__;let tab=0,pos=0;
const $=s=>document.querySelector(s);
function drawTabs(){$("#tabs").innerHTML=D.ac.map((a,i)=>`<button role="tab" aria-selected="${i===tab}" data-i="${i}">${a.id}</button>`).join("")}
function drawStage(){const s=D.ac[tab].steps;let then=false;
$("#steps").innerHTML=s.map((x,i)=>{if(x.k==="Then")then=true;
return`<li data-k="${x.k}" class="${i<pos?"seen":""} ${i===pos?"now":""} ${then&&x.k==="And"?"then":""}"><span class="k">${x.k}</span><span>${x.t.replace(/[&<]/g,c=>c==="&"?"&amp;":"&lt;")}</span></li>`}).join("");
$("#count").textContent=`Step ${pos+1} of ${s.length}`;$("#prev").disabled=pos===0;$("#next").disabled=pos===s.length-1;
const live=$("#live");live.textContent=`${s[pos].k} ${s[pos].t}`}
$("#tabs").onclick=e=>{const b=e.target.closest("button");if(!b)return;tab=+b.dataset.i;pos=0;drawTabs();drawStage()};
$("#prev").onclick=()=>{pos=Math.max(0,pos-1);drawStage()};
$("#next").onclick=()=>{pos=Math.min(D.ac[tab].steps.length-1,pos+1);drawStage()};
$("#all").onclick=()=>{pos=D.ac[tab].steps.length-1;document.querySelectorAll("#steps li").forEach(l=>l.classList.add("seen"));drawStage();document.querySelectorAll("#steps li").forEach(l=>l.classList.add("seen"))};
document.addEventListener("keydown",e=>{if(e.target.matches("input"))return;if(e.key==="ArrowRight")$("#next").click();if(e.key==="ArrowLeft")$("#prev").click()});
function progress(){const b=[...document.querySelectorAll(".check input")];const n=b.filter(x=>x.checked).length;
$("#bar").style.width=(100*n/b.length)+"%";$("#prog").textContent=`${n} of ${b.length} checked`}
document.querySelector(".check").addEventListener("change",progress);
function copy(text,btn,label){navigator.clipboard.writeText(text).then(()=>{btn.textContent="Copied";setTimeout(()=>btn.textContent=label,1400)},()=>{btn.textContent="Copy failed — select manually"})}
$("#copyBranch").onclick=e=>copy(D.branch,e.target,"Copy branch name");
$("#copyCheck").onclick=e=>{let md="";document.querySelectorAll(".check section").forEach(s=>{md+=`### ${s.querySelector("h3").textContent}\\n`;
s.querySelectorAll("label").forEach(l=>{md+=`- [${l.querySelector("input").checked?"x":" "}] ${l.querySelector("span").textContent}\\n`});md+="\\n"});copy(md,e.target,"Copy checklist as markdown")};
drawTabs();drawStage();progress();
"""


def page(st):
    data = {"branch": st.branch, "ac": [{"id": i, "steps": steps(t)} for i, t in st.ac]}
    before = "".join(chip(d, "") for d in st.deps) or '<p class="empty">Nothing — only module prerequisites.</p>'
    after = "".join(chip(u, "") for u in st.unblocks) or '<p class="empty">No later story depends on this directly.</p>'
    traps = "".join(f"<li><b>{i}</b> {html.escape(t)}</li>" for i, t in st.traps) or "<li>None beyond the standard checks.</li>"
    if st.screen:
        screen = (f'<div class="frame"><iframe title="Prototype screen {st.screen}" loading="lazy" '
                  f'src="../personas-prototype.html#{st.screen}"></iframe>'
                  f'<p>Prototype route <code>#{st.screen}</code>. The prototype is the source of truth for this screen. '
                  f'<a href="../personas-prototype.html#{st.screen}">Open full size</a></p></div>')
    else:
        screen = '<p class="note">This story has no screen of its own. It is proved entirely by tests.</p>'
    groups = "".join(
        f"<section><h3>{html.escape(g)}</h3>" + "".join(
            f'<label><input type="checkbox"><span>{html.escape(c)}</span></label>' for c in items) + "</section>"
        for g, items in checklist(st))
    story_link = f"../../{st.story_path}"
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{st.key} · {html.escape(st.title)} — story demo</title>
<style>{CSS}</style></head><body><div class="wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="../developer-board.html">Developer board</a><span>/</span>
<span>{html.escape(st.module['name'])}</span><span>/</span><span>{html.escape(st.feature['name'])}</span></nav>
<h1>{html.escape(st.title)}</h1>
<div class="meta"><span class="tag key">{st.key}</span><span class="tag">Tier {st.tier}</span>
<span class="tag">{st.priority}</span><span class="tag">{', '.join(st.kind)}</span></div>
<div class="story"><p><b>As a</b> {html.escape(st.persona)}</p><p><b>I want</b> {html.escape(st.want)}</p>
<p><b>So that</b> {html.escape(st.so)}.</p></div>
<div class="tools"><button id="copyBranch">Copy branch name</button>
<a class="btn" href="{story_link}">Open the story file</a></div>
<p class="note">Branch <code>{st.branch}</code> · Issue <code>{html.escape(st.issue_title)}</code></p>

<h2>Where it sits</h2>
<div class="flow"><div class="col"><h3>Needs merged first</h3>{before}</div><div class="arrow" aria-hidden="true">→</div>
<div class="col"><h3>This story</h3><div class="node me"><b>{st.key}</b><span>{html.escape(st.title)}</span></div></div>
<div class="arrow" aria-hidden="true">→</div><div class="col"><h3>Unblocks</h3>{after}</div></div>

<h2>Scenarios, step by step</h2>
<p class="note">Each scenario is an acceptance criterion. Step through it with the buttons or the arrow keys.
Every step must be true in the finished feature, and each scenario needs a test titled with its ID.</p>
<div class="tabs" id="tabs" role="tablist" aria-label="Acceptance criteria"></div>
<div class="stage"><ol class="steps" id="steps"></ol>
<div class="nav"><button id="prev">Back</button><button id="next" class="primary">Next step</button>
<button id="all">Show all</button><span class="count" id="count"></span></div>
<div id="live" class="note" aria-live="polite" style="position:absolute;left:-9999px"></div></div>

<h2>Traps to test for</h2>
<ul class="traps">{traps}</ul>

<h2>Screen</h2>
{screen}

<h2>Verification checklist</h2>
<p class="note">Tick as you collect evidence, then copy it into the pull request. Ticks are not saved on this page.</p>
<div class="bar" aria-hidden="true"><i id="bar"></i></div><p class="note" id="prog"></p>
<div class="check">{groups}</div>
<div class="tools"><button id="copyCheck" class="primary">Copy checklist as markdown</button></div>
</div>
<script>{JS.replace("__DATA__", json.dumps(data))}</script>
</body></html>"""


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.html"):
        old.unlink()
    for st in STORIES:
        (ROOT / st.demo_path).write_text(page(st), encoding="utf-8")
    print(f"Wrote {len(STORIES)} demo pages to mocks/stories/")


if __name__ == "__main__":
    main()
