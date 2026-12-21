import { marked, valid, passed } from "./rules.js";

const busy = new Set();
const approved = new WeakSet();

export async function resolve(use) {
  const {item,actor,shared} = use;
  if (!valid(item,actor,game.time.worldTime) || actor.items.get(item.id) !== item) {
    ui.notifications.warn("This dream has ended or the feat is missing.");
    return 1;
  }
  if (busy.has(actor.uuid)) return 1;
  busy.add(actor.uuid);
  try {
    const cost = item.system.atWill ? 0 : Math.max(1, Number(shared.rollData.chargeCost || item.getDefaultChargeCost()));
    if (!Number.isFinite(cost) || cost > item.charges) {
      ui.notifications.warn("No use available for this spell.");
      return 1;
    }
    const result = await actor.rollSavingThrow("will", {
      skipDialog:true, rollMode:shared.rollMode, token:use.token, dc:20
    });
    if (!result) return 1;
    if (passed(result)) {
      approved.add(use);
      return 0;
    }
    if (cost) await item.addCharges(-cost);
    const damage = await new Roll("1d2").evaluate();
    await actor.update({"system.abilities.wis.damage": Number(actor.system.abilities.wis.damage ?? 0) + damage.total});
    await damage.toMessage({
      speaker: ChatMessage.getSpeaker({actor,token:use.token}),
      flavor: "Dreamed Secrets · DC 20 Will failed · " + foundry.utils.escapeHTML(item.name)
        + " fizzles. " + (cost ? "Use spent. " : "") + "Wisdom damage"
    }, {rollMode:shared.rollMode});
    return 1;
  } finally { busy.delete(actor.uuid); }
}

// PF1 awaits this instance method after parsing the dialog and before applying effects.
export function guard(use) {
  if (!marked(use.item)) return;
  const check = use.checkAttackRequirements;
  use.checkAttackRequirements = async function(...args) {
    const error = await check.apply(this,args);
    if (error) return error;
    try { return await resolve(this); }
    catch (e) {
      console.error("Dreamed Secrets",e);
      ui.notifications.error("Dreamed Secrets stopped the cast. Check the save, uses and Wisdom damage. " + e.message);
      return 1;
    }
  };
}
export function preventBypass(use) {
  if (marked(use.item) && !approved.has(use)) {
    ui.notifications.error("Dreamed Secrets could not verify this cast. Use the PF1 spell action.");
    return false;
  }
}
