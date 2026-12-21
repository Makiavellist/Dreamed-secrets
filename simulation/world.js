// Minimal PF1 / Foundry doubles. Two distinct pages communicate through the runner.
const mod = "dreamed-secrets";
const hooks = {};
const on = (name, fn) => hooks[name] = fn;
window.Hooks = { on, once:on };
window.log = { errors:[], warnings:[], messages:[], saves:[], damage:[], effects:[] };
window.ui = { notifications:{
  warn:m=>log.warnings.push(m), error:m=>log.errors.push(m)
}};
function dialog(config, confirm=false) {
  return new Promise(resolve=>{
    const d = document.createElement("dialog");
    d.innerHTML="<form><h3></h3>"+config.content+"</form>";
    const form=d.querySelector("form");
    d.querySelector("h3").textContent=config.window.title;
    document.body.append(d);
    const buttons=confirm?[{...config.yes,action:"yes"},{...config.no,action:"no"}]:config.buttons;
    for(const entry of buttons){
      const button=document.createElement("button");
      button.textContent=entry.label;
      button.dataset.action=entry.action;
      button.formNoValidate=entry.action!=="choose";
      form.append(button);
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const b=e.submitter;
      const result=confirm ? b.dataset.action==="yes" : buttons.find(x=>x.action===b.dataset.action).callback(e,b);
      d.close();d.remove();resolve(result);
    };
    d.oncancel=()=>{d.remove();resolve(null);};
    d.showModal();
    config.render?.(new Event("render"),{element:d});
  });
}
window.foundry={applications:{api:{DialogV2:{wait:dialog,confirm:c=>dialog(c,true)}}},utils:{
  randomID:()=>crypto.randomUUID().replaceAll("-","").slice(0,16),
  escapeHTML:s=>{const el=document.createElement("span");el.textContent=s;return el.innerHTML;}
}};
const users=["player","gm"].map(id=>({id,name:id,active:true,isSelf:id===selfId,isGM:id==="gm"}));
users[0].character={id:"hero"};
users.get=id=>users.find(u=>u.id===id);
Object.defineProperty(users,"activeGM",{get:()=>users[1].active?users[1]:undefined});
const docs=[["light",0],["shield",1],["blur",2],["fireball",3],["dimension door",4],["bless",null]]
  .map(([name,n])=>({_id:name,name,type:"spell",system:{level:1,learnedAt:{class:n===null?{cleric:1}:{wizard:n}}}}));
const pack={getIndex:async()=>docs,getDocument:async id=>{
  const d=docs.find(x=>x._id===id);
  return {...d,uuid:"Compendium.pf1.spells."+id,toObject:()=>structuredClone(d)};
}};
const items=[];
items.get=id=>items.find(i=>i.id===id);
const book=(name,kind,n,mode)=>({name,kind,inUse:true,spellPreparationMode:mode,
  spells:Object.fromEntries(Array.from({length:n+1},(_,i)=>["spell"+i,{max:2,value:2}]))});
window.actor={
  id:"hero",uuid:"Actor.hero",name:"Neris",isOwner:true,type:"character",items,
  flags:{},system:{abilities:{wis:{damage:2}},attributes:{spells:{spellbooks:{
    primary:book("Cleric","divine",4,"prepared"),second:book("Oracle","divine",3,"spontaneous"),
    third:book("Wizard","arcane",8,"prepared")
  }}}},
  testUserPermission:u=>u.id==="player",
  getFlag:(scope,key)=>actor.flags[scope]?.[key],
  setFlag:(scope,key,value)=>actor.update({["flags."+scope+"."+key]:value}),
  update:change=>send({type:"update",change}),
  async createEmbeddedDocuments(_,data){
    const rows=data.map(d=>({...d,id:foundry.utils.randomID()}));
    await send({type:"add",rows});
    return rows.map(i=>items.get(i.id));
  },
  deleteEmbeddedDocuments:(_,ids)=>send({type:"delete",ids}),
  async rollSavingThrow(type,options){
    log.saves.push([type,options.dc,options.skipDialog]);
    return {rolls:[{total:outcome.total,dice:[{faces:20,results:[{result:outcome.die,active:true}]}]}]};
  }
};
window.game={user:users.get(selfId),users,actors:[actor],system:{id:"pf1"},time:{worldTime:100},
  modules:new Map([[mod,{}]]),packs:new Map([["pf1.spells",pack]])};
window.ChatMessage={getSpeaker:()=>({actor:"hero"}),create:message=>send({type:"chat",message})};
window.Roll=class {
  constructor(formula){if(formula!=="1d2")throw Error(formula);}
  async evaluate(){this.total=outcome.damage;return this;}
  async toMessage(data){log.damage.push([this.total,data.flavor]);}
};
function set(target,path,val){
  const parts=path.split("."),key=parts.pop();
  for(const p of parts) target=target[p]??={};
  if(key.startsWith("-="))delete target[key.slice(2)];
  else target[key]=structuredClone(val);
}
function attach(data){
  const item={...data};
  const pool=()=>{
    const b=actor.system.attributes.spells.spellbooks[item.system.spellbook];
    return b?.spellPreparationMode==="spontaneous"?b.spells["spell"+item.system.level]:item.system.preparation;
  };
  Object.defineProperty(item,"charges",{get:()=>pool().value});
  item.addCharges=async delta=>{pool().value+=delta;};
  items.push(item);
}
attach({id:"feat",type:"feat",system:{},name:"Dreamed Secrets"});
attach({id:"ordinary",type:"spell",system:{spellbook:"primary",preparation:{value:2}},name:"fireball"});
window.sheet=()=>{
  const root=document.querySelector("main");
  root.innerHTML='<header class="sheet-header"></header>';
  for(const item of items){
    const row=document.createElement("div");row.dataset.itemId=item.id;row.textContent=item.name;root.append(row);
  }
  hooks.renderActorSheet({actor},[root]);
};
window.receive=event=>{
  if(event.type==="update"){
    const delta={};
    for(const [path,value] of Object.entries(event.change)){set(actor,path,value);set(delta,path,value);}
    hooks.updateActor(actor,delta);
  }
  if(event.type==="add")event.rows.forEach(attach);
  if(event.type==="delete")for(const id of event.ids){
    const item=items.get(id);
    if(!item)throw Error("Duplicate delete "+id);
    items.splice(items.indexOf(item),1);hooks.deleteItem({...item,actor});
  }
  if(event.type==="chat" && event.message.whisper.includes(selfId))log.messages.push(event.message);
  sheet();
};
window.rest=hours=>{hooks.pf1ActorRest(actor,{hours});};
window.advance=time=>{game.time.worldTime=time;hooks.updateWorldTime(time);};
window.cast=async(name,total,die,damage=1,cancel=false)=>{
  window.outcome={total,die,damage};
  const item=items.find(i=>i.name===name);
  const use={actor,item,shared:{rollData:{chargeCost:1},rollMode:"publicroll"},checkAttackRequirements:()=>item.charges<1?3:0};
  hooks.pf1CreateActionUse(use);
  if(cancel)return "cancelled";
  if(await use.checkAttackRequirements()>0)return "stopped";
  if(hooks.pf1PreActionUse(use)===false)return "blocked";
  await item.addCharges(-1); log.effects.push(item.name);return "cast";
};
window.start=async()=>{
  await import("/scripts/main.js");
  hooks.init();hooks.ready();sheet();
};
window.reconnect=()=>{users[1].active=true;hooks.ready();};
window.dreams=()=>items.filter(i=>i.flags?.[mod]?.dream);
window.cycle=()=>actor.getFlag(mod,"cycle");
