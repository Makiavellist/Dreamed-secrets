const {chromium,firefox}=require("playwright-core");
const assert=require("node:assert/strict");
const manifest=require("../release/module.json");
const errors=[];
async function run(browser){
  const pages=await Promise.all([browser.newPage(),browser.newPage()]);
  const [p,g]=pages;
  const ok=label=>console.log("PASS",label);
  const clients=["player","gm"];
  const events=[];
  for(const [i,page] of pages.entries()){
    page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
    page.on("console",m=>{if(m.type()==="error") console.error(m.text());});
    page.setDefaultTimeout(4500);
    await page.route("https://sim.test/**",route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><link rel="stylesheet" href="/'+manifest.styles[0]+'"><main></main>'});
      if(!/^\/(scripts|styles)\/[a-z.-]+$/.test(path))return route.abort();
      return route.fulfill({path:"release"+path});
    });
    await page.exposeFunction("send",async event=>{
      events.push([clients[i],event.type]);
      await Promise.all(pages.map(client=>client.evaluate(e=>receive(e),event)));
    });
    await page.goto("https://sim.test/");
    await page.evaluate(id=>window.selfId=id,clients[i]);
    await page.addScriptTag({path:"simulation/world.js"});
    await page.evaluate(()=>start());
  }
  const choose=async(a,b)=>{
    await p.selectOption("[name=spell0]",a);
    await p.selectOption("[name=spell1]",b);
    await p.click("[data-action=choose]");
    await p.waitForFunction(([a,b])=>dreams().length===2 && dreams().every((d,i)=>d.name==="☾ "+[a,b][i]+" [Dreamed]" && d.flags["dreamed-secrets"].dream.key===cycle().key),[a,b]);
  };
  const repick=async()=>{await p.click(".ds-open");await p.click("[data-action=yes]");};
  const cast=(...args)=>p.evaluate(args=>cast(...args),args);
  const stats=()=>p.evaluate(()=>[log.saves.length,log.effects.length,actor.system.abilities.wis.damage,dreams().map(i=>i.charges)]);
  const dialogs=async()=>Promise.all(pages.map(c=>c.locator("dialog").count()));
  await p.evaluate(()=>{actor.items[0].name="Another feat";sheet();rest(8);});
  assert.equal(await p.locator(".ds-open").count(),0);
  assert.deepEqual(events,[]);
  await p.evaluate(()=>{actor.items[0].name="Dreamed Secret";sheet();rest(7);});
  assert.equal(await p.locator(".ds-open").count(),1);
  assert.deepEqual(events,[]);
  ok("No feat, singular feat, and seven-hour rest");
  await g.evaluate(()=>rest(8));
  await p.waitForSelector(".ds-pick");
  assert.deepEqual(await dialogs(),[1,0]);
  assert.deepEqual(await p.locator("[name=book] option").allTextContents(),["Cleric · highest level 4","Oracle · highest level 3"]);
  assert.deepEqual(await p.locator("[name=spell0] option").allTextContents(),["0 · light","1 · shield","2 · blur","3 · fireball"]);
  await p.fill("input:first-of-type >> nth=0","FIRE");
  assert.equal(await p.locator("[name=spell0] option").count(),1);
  await p.selectOption("[name=spell0]","fireball");
  assert.ok(await p.locator("[name=spell1] option[value=fireball]").isDisabled());
  await p.click("[data-action=cancel]");
  await p.click(".ds-open");
  await p.waitForSelector(".ds-pick");
  await p.keyboard.press("Escape");
  await p.waitForSelector("dialog",{state:"detached"});
  assert.equal(await p.evaluate(()=>cycle().open),true);
  await p.click(".ds-open");
  await choose("fireball","shield");
  ok("GM rest prompts only owner, two divine books, level cap, filter, duplicate block, cancel/resume");
  for(const page of pages){
    assert.equal(await page.locator(".ds-glow").count(),2);
    assert.equal(await page.locator(".ds-glow").first().evaluate(el=>getComputedStyle(el).borderLeftWidth),"4px");
  }
  assert.deepEqual(await stats(),[0,0,2,[0,0]]);
  const fire="☾ fireball [Dreamed]";
  assert.equal(await cast(fire,10,5),"stopped");
  await p.evaluate(()=>dreams()[0].system.preparation.value=2);
  assert.equal(await cast(fire,10,5,2,true),"cancelled");
  assert.deepEqual(await stats(),[0,0,2,[2,0]]);
  assert.equal(await cast(fire,19,10,2),"stopped");
  assert.deepEqual(await stats(),[1,0,4,[1,0]]);
  assert.equal(await cast(fire,20,11),"cast");
  assert.deepEqual(await stats(),[2,1,4,[0,0]]);
  assert.equal(await cast("fireball",1,1),"cast");
  assert.deepEqual(await stats(),[2,2,4,[0,0]]);
  ok("CSS, preparation, cancellation, DC 19 failure and 20 success, ordinary copy untouched by guard");
  await p.click(".ds-open");
  assert.match(await p.innerText("dialog"),/illegal/);
  await p.click("[data-action=no]");
  assert.equal(await g.evaluate(()=>log.messages.length),0);
  await repick();
  await p.selectOption("[name=book]","second");
  assert.equal(await p.locator("[name=spell1] option[value=fireball]").count(),0);
  await choose("shield","blur");
  await g.waitForFunction(()=>log.messages.length===1);
  const msg=await g.evaluate(()=>log.messages[0]);
  assert.deepEqual(msg.whisper,["gm"]);assert.equal(msg.blind,true);assert.equal(msg.sound,null);
  assert.match(msg.content,/player changed Neris/);
  assert.equal(await p.evaluate(()=>log.messages.length),0);
  assert.deepEqual(events.filter(e=>e[1]==="chat"),[["gm","chat"]]);
  ok("Illegal-change warning, cancellation, single GM-authored silent whisper");
  assert.deepEqual(await stats(),[2,2,4,[2,2]]);
  assert.equal(await cast("☾ shield [Dreamed]",26,1),"stopped");
  assert.equal(await cast("☾ blur [Dreamed]",18,20),"cast");
  assert.deepEqual(await stats(),[4,3,5,[1,1]]);
  assert.ok(await p.evaluate(()=>log.saves.every(([type,dc,skip])=>type==="will"&&dc===20&&skip)));
  ok("Spontaneous slots, natural 1 and 20, cumulative damage and automatic Will checks");
  for(const page of pages)await page.evaluate(()=>{game.users[1].active=false;advance(500);});
  await repick();await choose("light","fireball");
  assert.equal(await g.evaluate(()=>log.messages.length),1);
  await g.evaluate(()=>reconnect());
  await g.waitForFunction(()=>log.messages.length===2 && !Object.keys(actor.getFlag("dreamed-secrets","notices")).length);
  await p.evaluate(()=>{game.users[1].active=true;advance(86499);});
  assert.equal(await p.evaluate(()=>dreams().length),2);
  await p.evaluate(()=>advance(86500));
  await p.waitForFunction(()=>!dreams().length);
  assert.ok(await p.evaluate(()=>!!actor.items.get("ordinary")));
  ok("Queued GM notification on reconnect, unchanged expiry after repick, 24-hour removal");
  await p.evaluate(()=>rest(8));await choose("shield","blur");
  await p.evaluate(()=>actor.deleteEmbeddedDocuments("Item",["feat"]));
  await p.waitForFunction(()=>!dreams().length);
  assert.equal(await p.locator(".ds-open").count(),0);
  for(const page of pages)assert.deepEqual(await page.evaluate(()=>log.errors),[]);
  assert.deepEqual(errors,[]);
  ok("Feat removal and clean client error logs");
}
(async()=>{
  const engine=process.argv[2] || "chromium";
  assert.ok(["firefox","chromium"].includes(engine));
  const browser=engine==="firefox" ? await firefox.launch() :
    await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome"});
  console.log("Testing",engine,browser.version(),"with Dreamed Secrets",manifest.version);
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
