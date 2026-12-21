export const ID = "dreamed-secrets";
export const DAY = 86400;
export const feat = actor => actor?.type === "character" && actor.items.some(i =>
  i.type === "feat" && [i.name,i.system.tag,i.system.identifier].some(s =>
    /^dreamed[\s_-]*secrets?$/i.test(String(s).trim())));
export const longRest = (options = {}) => Number(options.hours ?? 8) >= 8;
export const marked = item => item?.type === "spell" && item.flags?.[ID]?.dream;
export const valid = (item, actor, time) => {
  const d = marked(item);
  return !!d && feat(actor) && d.until > time && d.key === actor.getFlag(ID,"cycle")?.key;
};

export function wizardLevel(data) {
  const list = data?.learnedAt?.class ?? data?.learnedAt?.classes ?? [];
  const levels = [];
  for (const entry of Array.isArray(list) ? list : Object.entries(list)) {
    const name = entry?.name ?? entry?.class ?? entry?.key ?? entry?.[0];
    const raw = entry?.level ?? entry?.value ?? entry?.[1]?.level ?? entry?.[1];
    if (!String(name).split(/[,/;|]/).some(s => /^wiz(ard)?$/i.test(s.trim()))) continue;
    if (/^[0-9]$/.test(String(raw))) levels.push(Number(raw));
  }
  return levels.length ? Math.min(...levels) : null;
}

export function books(actor) {
  const result = [];
  for (const [id,b] of Object.entries(actor.system.attributes.spells?.spellbooks ?? {})) {
    if (!b || b.inUse === false || b.enabled === false) continue;
    const label = b.name || b.class || id;
    const tradition = [b.spellType,b.tradition,b.magicType,b.castingType,b.kind,b.type]
      .find(x => /^(arcane|divine|psychic|alchemy)$/i.test(x))?.toLowerCase();
    if ((tradition && tradition !== "divine") || b.psychic) continue;
    const descriptor = [b.class,label].join(" ");
    if (!tradition && /\b(wizard|witch|arcanist|sorcerer|bard|magus|summoner|skald|psychic|alchemist|investigator|bloodrager)\b/i.test(descriptor)) continue;
    let highest = 0;
    for (let n=1;n<=9;n++) {
      const row = b.spells?.["spell"+n] ?? b.spells?.[n] ?? b.slots?.[n];
      if (!row?.lowAbilityScore && Number(row?.max ?? row?.base) > 0) highest = n;
    }
    if (!highest) highest = Number(b.maxSpellLevel ?? 0);
    if (highest >= 1 && highest <= 9) result.push({id,label,highest,
      unknown: !tradition && !/\b(cleric|oracle|druid|paladin|ranger|shaman|warpriest|inquisitor|hunter|antipaladin|adept)\b/i.test(descriptor)});
  }
  return result;
}

export function passed(result) {
  const roll = result?.rolls?.[0] ?? result?.roll ?? result;
  const die = roll?.dice?.find(d => d.faces === 20);
  const natural = die?.results?.find(r => r.active !== false && !r.discarded)?.result ?? die?.total;
  if (!Number.isFinite(roll?.total) || !natural) throw Error("PF1 returned no readable Will save. Cast stopped.");
  return natural === 20 || (natural !== 1 && roll.total >= 20);
}
