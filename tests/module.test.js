import test from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {ID,feat,books,wizardLevel,passed,longRest,DAY} from "../scripts/rules.js";
import {guard,preventBypass} from "../scripts/cast.js";

const hooks = {};
globalThis.Hooks = {once:(k,f)=>hooks[k]=f,on:(k,f)=>hooks[k]=f};
const {copySpell} = await import("../scripts/main.js");
const roll=(total,natural)=>({rolls:[{total,dice:[{faces:20,results:[{result:natural,active:true}]}]}]});
const player={id:"P",name:"Player",isSelf:true,active:true};
const gm={id:"G",isGM:true,active:false};
const users=Object.assign([player,gm],{get:id=>users.find(u=>u.id===id)});
const api={};
const doc=(name,level)=>({type:"spell",name,_id:name,uuid:"Pack."+name,system:{learnedAt:{class:{wizard:level,cleric:1}}},
  toObject(){return {system:structuredClone(this.system),name,type:"spell"};}});
const spells=[doc("A",0),doc("B",3),doc("C",4),doc("D",2)];
const pack={getIndex:async()=>spells,getDocument:async id=>spells.find(s=>s.name===id)};
const divine={kind:"divine",spellPreparationMode:"prepared",spells:{spell4:{max:1,value:0},spell5:{max:1,lowAbilityScore:true}}};
const items=Object.assign([{type:"feat",name:"Dreamed Secrets",system:{}},{type:"spell",name:"B",id:"original"}],{get:id=>items.find(i=>i.id===id)});
const flags={};
let seq=0, alerts=[], errors=[], messages=[], dialogs=0, confirm=false;
const actor={type:"character",name:"Cleric",isOwner:true,uuid:"Actor.A",items,
  system:{attributes:{spells:{spellbooks:{primary:divine,second:{...divine,kind:"arcane"}}}},abilities:{wis:{damage:3}}},
  testUserPermission:()=>true,getFlag:(id,key)=>flags[key],
  async setFlag(id,key,value){await this.update({["flags."+id+"."+key]:value});},
  async update(change){
    const changes={};
    for(const [path,value] of Object.entries(change)){
      if(path==="system.abilities.wis.damage"){this.system.abilities.wis.damage=value;continue;}
      const [,,key,k]=path.split(".");
      if(!k) flags[key]=value;
      else if(k.startsWith("-=")) delete flags[key][k.slice(2)];
      else (flags[key]??={})[k]=value;
      changes[key]=flags[key];
    }
    hooks.updateActor(this,{flags:{[ID]:changes}});
  },
  async createEmbeddedDocuments(t,data){for(const i of data)items.push(Object.assign(i,{id:String(++seq)}));return data;},
  async deleteEmbeddedDocuments(t,ids){for(const id of ids){const i=items.findIndex(j=>j.id===id);assert.ok(i>=0);items.splice(i,1);}}
};
globalThis.game={system:{id:"pf1"},modules:new Map([[ID,api]]),user:player,users,actors:[actor],time:{worldTime:100},packs:new Map([["pf1.spells",pack]])};
globalThis.ui={notifications:{warn:m=>alerts.push(m),error:m=>errors.push(m)}};
globalThis.ChatMessage={getSpeaker:()=>({}),create:async m=>messages.push(m)};
globalThis.Roll=class {constructor(f){assert.equal(f,"1d2");} async evaluate(){this.total=2;return this;} async toMessage(){}};
globalThis.foundry={utils:{escapeHTML:String,randomID:()=>"key"+(++seq)},applications:{api:{DialogV2:{
  confirm:async()=>confirm,wait:async()=>({id:"primary",ids:++dialogs===1?["A","B"]:["B","D"]})
}}}};
hooks.init();
test("feat and night thresholds",()=>{
  assert.equal(feat(actor),true);
  assert.equal(feat({...actor,type:"npc"}),false);
  assert.equal(feat({...actor,items:[]}),false);
  assert.ok(longRest() && longRest({hours:8}) && !longRest({hours:7}));
});
test("wizard levels include zero and ignore other classes",()=>{
  assert.deepEqual(spells.map(i=>wizardLevel(i.system)),[0,3,4,2]);
  assert.equal(wizardLevel({learnedAt:{class:{sorcerer:2}}}),null);
  assert.equal(wizardLevel({learnedAt:{class:[["Sorcerer/Wizard",2]]}}),2);
  assert.deepEqual(books(actor).map(b=>[b.id,b.highest]),[["primary",4]]);
});
test("prepared vs known without changing source",()=>{
  assert.equal(copySpell(spells[1],divine,3,{}).system.preparation.value,0);
  assert.equal(copySpell(spells[1],{spellPreparationMode:"spontaneous"},3,{}).system.preparation.value,1);
  assert.equal(spells[1].system.preparation,undefined);
});
test("DC and natural rolls",()=>{
  assert.ok(passed(roll(20,10)) && passed(roll(18,20)));
  assert.ok(!passed(roll(19,15)) && !passed(roll(25,1)));
  assert.throws(()=>passed({}));
});
test("rest, cast, override, GM reconnect and expiry",async()=>{
  hooks.pf1ActorRest(actor,{hours:2});
  await tick();
  assert.equal(dialogs,0);
  hooks.pf1ActorRest(actor,{hours:8});
  await tick();
  assert.equal(dialogs,1);
  assert.equal(items.length,4);
  const item=items[3];
  assert.equal(item.system.level,3);
  item.charges=2;
  item.addCharges=async n=>item.charges+=n;
  const use=()=>({actor,item,shared:{rollData:{chargeCost:1}},checkAttackRequirements:()=>0});
  actor.rollSavingThrow=async id=>{assert.equal(id,"will");return roll(19,10);};
  const failed=use();guard(failed);
  assert.equal(await failed.checkAttackRequirements(),1);
  assert.equal(item.charges,1);
  assert.equal(actor.system.abilities.wis.damage,5);
  assert.equal(items.get(item.id),item);
  const ok=use();guard(ok);
  actor.rollSavingThrow=async()=>roll(20,10);
  assert.equal(await ok.checkAttackRequirements(),0);
  assert.equal(preventBypass(ok),undefined);
  assert.equal(item.charges,1); // PF1 deducts only after the check succeeds.
  const empty=use();empty.checkAttackRequirements=()=>3;guard(empty);
  assert.equal(await empty.checkAttackRequirements(),3);
  await api.api.pick(actor);
  assert.equal(dialogs,1);
  assert.equal(flags.notices,undefined);
  confirm=true;
  game.time.worldTime+=200;
  await api.api.pick(actor);
  assert.equal(items.length,4);
  assert.equal(items.get(item.id),undefined);
  assert.equal(flags.cycle.until,100+DAY);
  assert.equal(messages.length,0);
  users.activeGM=gm;gm.active=gm.isSelf=true;player.isSelf=false;
  hooks.ready();await tick();
  assert.equal(messages.length,1);
  assert.deepEqual(messages[0].whisper,["G"]);
  assert.ok(messages[0].blind);
  assert.deepEqual(flags.notices,{});
  player.active=false;
  game.time.worldTime=100+DAY;hooks.updateWorldTime();await tick();
  assert.deepEqual(errors,[]);
  assert.equal(items.length,2);
  assert.ok(items.get("original"));
});
