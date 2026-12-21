import {ID,DAY,feat,longRest,marked,valid,wizardLevel,books} from "./rules.js";
import {guard,preventBypass} from "./cast.js";

const now = () => game.time.worldTime;
const cycle = actor => actor.getFlag(ID,"cycle");
const escape = s => foundry.utils.escapeHTML(String(s));
const report = e => { console.error(ID,e); ui.notifications.error("Dreamed Secrets · " + e.message); };
const Dialog = () => foundry.applications.api.DialogV2;
const dreams = actor => actor.items.filter(marked);
const picking = new Map();
const editing = new Set();

function chooser(actor) {
  const owners = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission(u,"OWNER"));
  return owners.find(u => u.character?.id === actor.id) ?? owners[0] ?? game.users.activeGM;
}

async function clean(actor) {
  if (!actor.isOwner || editing.has(actor.uuid)) return;
  const ids = dreams(actor).filter(i => !valid(i,actor,now())).map(i => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item",ids);
}

async function rest(actor,options) {
  if (!actor.isOwner || !feat(actor) || !longRest(options)) return;
  const key = foundry.utils.randomID();
  await actor.setFlag(ID,"cycle",{key,until:now()+DAY,open:true});
}

async function catalog() {
  const pack = game.packs.get("pf1.spells");
  if (!pack) throw Error("PF1 Spells compendium unavailable.");
  const index = await pack.getIndex({fields:["system.learnedAt.class"]});
  const rows = [];
  for (const i of index) {
    const level = wizardLevel(i.system);
    if (level !== null && i.type === "spell") rows.push({id:i._id,name:i.name,level});
  }
  if (!rows.length) throw Error("No wizard spells found. Check PF1 compendium access.");
  return rows.sort((a,b) => a.level-b.level || a.name.localeCompare(b.name));
}

async function choose(actor,options,rows) {
  const controls = [0,1].map(n => `<fieldset><legend>Spell ${n+1}</legend>
    <input type="search" placeholder="Filter by spell name" aria-label="Filter spell ${n+1}">
    <select name="spell${n}" size="6" required aria-label="Spell ${n+1}"></select></fieldset>`).join("");
  const names = options.map(b => `<option value="${escape(b.id)}">${escape(b.label)} · highest level ${b.highest}${b.unknown?" (confirm divine)":""}</option>`).join("");
  return Dialog().wait({
    window:{title:"Dreamed Secrets · "+actor.name},position:{width:490},
    content:`<div class="ds-pick"><label>Divine spellbook<select name="book">${names}</select></label>
      <p class="ds-limit"></p>${controls}<small>Will DC 20 on every attempt. Failure spends the use and deals 1d2 Wisdom damage.</small></div>`,
    render:(_event,app) => {
      const root = app.element.querySelector(".ds-pick");
      const book = root.querySelector("[name=book]");
      const selects = [...root.querySelectorAll("fieldset select")];
      const inputs = [...root.querySelectorAll("input")];
      function refresh() {
        const max = options.find(b => b.id===book.value).highest-1;
        root.querySelector(".ds-limit").textContent = "Choose two different wizard spells of level 0–"+max+". Prepare them normally if required.";
        const current = selects.map(s => s.value);
        selects.forEach((select,n) => {
          const filter = inputs[n].value.trim().toLowerCase();
          const matches = rows.filter(r => r.level<=max && r.name.toLowerCase().includes(filter));
          select.replaceChildren(...matches.map(r => {
            const opt = new Option(r.level+" · "+r.name,r.id);
            opt.disabled = r.id===current[1-n];
            return opt;
          }));
          select.value = current[n];
        });
      }
      book.onchange = refresh;
      inputs.forEach(i => i.oninput=refresh);
      selects.forEach(s => s.onchange=()=>{
        for (const [n,el] of selects.entries()) for (const o of el.options) o.disabled=o.value===selects[1-n].value;
      });
      refresh();
    },
    buttons:[{action:"choose",label:"Learn two spells",default:true,callback:(_event,button)=>{
      const data = new FormData(button.form);
      return {id:data.get("book"), ids:[data.get("spell0"),data.get("spell1")]};
    }},{action:"cancel",label:"Cancel",callback:()=>null}],rejectClose:false
  });
}

export function copySpell(doc,book,level,state) {
  const data = doc.toObject();
  delete data._id;
  delete data.folder;
  delete data.ownership;
  const known = book.spellPreparationMode==="spontaneous" || (book.spontaneous && !book.prepared) ? 1 : 0;
  data.name = "☾ "+data.name+" [Dreamed]";
  data.flags ??= {};
  data.flags[ID] = {dream:{key:state.key,until:state.until,source:doc.uuid}};
  Object.assign(data.system,{level,spellbook:state.book,domain:false,preparation:{value:known,max:known}});
  return data;
}

async function commit(actor,choice,start,legal) {
  if (editing.has(actor.uuid)) return;
  editing.add(actor.uuid);
  let made = [];
  try {
    const book = books(actor).find(b => b.id===choice.id);
    if (!book || !choice.ids.every(Boolean) || new Set(choice.ids).size!==2) throw Error("Choose two different spells.");
    const docs = await Promise.all(choice.ids.map(id=>game.packs.get("pf1.spells").getDocument(id)));
    const state = {key:foundry.utils.randomID(),book:book.id,open:false,
      until:start?.until>now()?start.until:now()+DAY};
    const data = docs.map(doc => {
      const level = wizardLevel(doc?.system);
      if (doc?.type!=="spell" || level===null || level>=book.highest) throw Error("Ineligible wizard spell.");
      return copySpell(doc,actor.system.attributes.spells.spellbooks[book.id],level,state);
    });
    if (new Set(docs.map(d=>d.name.toLowerCase())).size!==2) throw Error("Choose two different spells.");
    function check() {
      if (!actor.isOwner || !feat(actor) || cycle(actor)?.key!==start?.key || (legal && start.until<=now()))
        throw Error("Selection changed or expired. Reopen Dreamed Secrets.");
    }
    check();
    const old = dreams(actor);
    made = await actor.createEmbeddedDocuments("Item",data);
    if (made.length!==2) throw Error("PF1 could not create both spells.");
    check();
    const changes = {["flags."+ID+".cycle"]:state};
    if (!legal) changes["flags."+ID+".notices."+state.key] = {
      user:game.user.id, before:old.map(i=>i.name), after:docs.map(d=>d.name), time:now()
    };
    await actor.update(changes);
    if (cycle(actor)?.key!==state.key) throw Error("Selection was not saved.");
    made = [];
    if (old.length) await actor.deleteEmbeddedDocuments("Item",old.map(i=>i.id));
  } catch(e) {
    if (made.length) await actor.deleteEmbeddedDocuments("Item",made.map(i=>i.id));
    throw e;
  } finally { editing.delete(actor.uuid); }
}

async function pick(actor) {
  if (!actor?.isOwner || !feat(actor)) return;
  const start = cycle(actor);
  const legal = !!start?.open && start.until>now();
  const ticket = start?.key ?? "";
  if (picking.get(actor.uuid)===ticket) return;
  picking.set(actor.uuid,ticket);
  try {
    if (!legal && !await Dialog().confirm({window:{title:"Illegal spell change"},
      content:"<p>Changing Dreamed Secrets without a new night’s rest is illegal. Replace the spells anyway?</p>",
      yes:{label:"Continue anyway"},no:{label:"Cancel",default:true},rejectClose:false})) return;
    const options = books(actor).sort((a,b)=>b.highest-a.highest);
    if (!options.length) throw Error("Enable a divine spellbook with available spell levels.");
    const choice = await choose(actor,options,await catalog());
    if (choice) await commit(actor,choice,start,legal);
  } catch(e) { report(e); }
  finally { if (picking.get(actor.uuid)===ticket) picking.delete(actor.uuid); }
}

// The active GM authors the private message. Pending events survive GM disconnects.
const delivering = new Set();
async function notify(actor) {
  if (!game.users.activeGM?.isSelf || delivering.has(actor.uuid)) return;
  delivering.add(actor.uuid);
  try {
    for (const [key,n] of Object.entries(actor.getFlag(ID,"notices")??{})) {
      if (!/^[a-zA-Z0-9]+$/.test(key)) continue;
      const user = game.users.get(n.user);
      const whisper = game.users.filter(u=>u.isGM).map(u=>u.id);
      if (!whisper.length) return;
      await ChatMessage.create({whisper,blind:true,sound:null,
        content:"<strong>Dreamed Secrets · off-rest change</strong><p>"+escape(user?.name??n.user)+" changed "+escape(actor.name)+
          " without a new rest at world time "+Number(n.time)+".</p>"+escape(n.before.join(", ")||"None")+" → "+escape(n.after.join(", "))});
      await actor.update({["flags."+ID+".notices.-="+key]:null});
    }
  } finally { delivering.delete(actor.uuid); }
}

function sync(actor,prompt=false) {
  if (actor.type!=="character") return;
  if (Object.keys(actor.getFlag(ID,"notices")??{}).length) notify(actor).catch(console.error);
  if ((cycle(actor) || dreams(actor).length) && chooser(actor)?.isSelf) {
    clean(actor).catch(report);
    if (prompt && cycle(actor)?.open && cycle(actor).until>now()) pick(actor);
  }
}
function sheet(app,html) {
  const actor = app.actor ?? app.document;
  const root = html[0] ?? html;
  if (!actor || actor.type!=="character" || !root.querySelector) return;
  for (const i of dreams(actor)) root.querySelectorAll('[data-item-id="'+i.id+'"]').forEach(el=>el.classList.add("ds-glow"));
  if (!actor.isOwner || !feat(actor) || root.querySelector(".ds-open")) return;
  const button = document.createElement("button");
  button.type="button";
  button.className="ds-open";
  button.textContent="☾ Dreamed Secrets";
  button.onclick=e=>{e.preventDefault();e.stopPropagation();pick(actor);};
  (root.querySelector(".sheet-header")??root.querySelector("form")??root).prepend(button);
}

Hooks.once("init",()=>{
  if (game.system.id!=="pf1") return;
  game.modules.get(ID).api={pick};
  Hooks.on("pf1ActorRest",(actor,options)=>{rest(actor,options).catch(report);});
  Hooks.on("pf1CreateActionUse",guard);
  Hooks.on("pf1PreActionUse",preventBypass);
  Hooks.on("renderActorSheet",sheet);
  Hooks.on("renderActorSheetV2",sheet);
  Hooks.on("updateActor",(actor,change)=>{
    const flags=change.flags?.[ID];
    if (flags?.cycle || flags?.notices) sync(actor,!!flags?.cycle?.key && !!cycle(actor)?.open);
  });
  Hooks.on("deleteItem",item=>{
    if (item.type==="feat" && item.actor && !feat(item.actor)) sync(item.actor);
  });
  Hooks.on("updateWorldTime",()=>game.actors.forEach(a=>sync(a)));
  Hooks.once("ready",()=>game.actors.forEach(a=>sync(a,true)));
});
