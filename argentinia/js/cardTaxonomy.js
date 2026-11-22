// Catalogue discovery only: derived from rules data, never a gameplay or bot policy.
import { ARCHETYPE_IDS, getArchetypeDefinition, inferCardDeckProfile } from './deckIntelligence.js';
import { normalizeManaAbility } from './manaSources.js';
import { publicKeywordLabel } from './publicTerminology.js';

const ignored = new Set(['acquisition','discovery','publication','image','flavorText','canonicalFlavorText']);
export function collectCardRules(card) {
  const effects = new Set(), events = new Set(), counterTypes = new Set(), nodes = [];
  const seen = new Set();
  const visit = value => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) { value.forEach(visit); return; }
    nodes.push(value);
    if (typeof value.type === 'string') effects.add(value.type);
    if (typeof value.event === 'string') events.add(value.event);
    if (typeof value.counterType === 'string') counterTypes.add(value.counterType);
    for (const [key, child] of Object.entries(value)) if (!ignored.has(key)) visit(child);
  };
  visit(card);
  return { effects, events, counterTypes, nodes,
    keywords: new Set((card?.keywords || []).map(keyword => String(keyword).toLowerCase())) };
}

const def = (key, label, effectTypes = [], extra = {}) => Object.freeze({key,label,effectTypes,...extra});
export const CARD_BROWSER_MECHANICS = Object.freeze([
  def('poison','☠️ Veneno',['poison','proliferate'],{keywords:['infect']}),
  def('draw','🃏 Robo',['draw','draw_and_lose_life','loot','rummage','draw_then_top','refill_each_hand']),
  def('heal','❤️ Curación',['heal','drain'],{keywords:['lifelink']}),
  def('selection','Mirar / ordenar biblioteca',['scry','surveil','look_at_top','draw_then_top'],{matches:r=>r.nodes.some(n=>n.type==='private_zone_move'&&n.zone==='deck')}),
  def('reveal','Revelar / elegir cartas',[],{matches:r=>r.nodes.some(n=>n.reveal===true||n.visibility==='reveal_candidates')}),
  def('search','Buscar en biblioteca',['search_library','search_land']),
  def('discard','Descarte',['discard','loot','rummage'],{matches:r=>r.nodes.some(n=>n.type==='private_zone_move'&&n.destination==='graveyard'&&(n.zone||n.sourceZone)==='hand'||n.type==='refill_each_hand'&&n.move==='discard')}),
  def('damage','Daño / drenaje',['damage','drain','fight']),
  def('life_loss','Pérdida de vida',['lose_life','draw_and_lose_life']),
  def('tokens','Crear fichas',['create_tokens'],{matches:r=>r.events.has('token_create')}),
  def('counters','Contadores',['add_counter','remove_counter','add_counters_to_source','proliferate'],{matches:r=>r.events.has('counter_add')||r.events.has('counter_added')||r.events.has('counter_removed')||r.counterTypes.size>0}),
  def('charge','Cargas',[],{matches:r=>r.counterTypes.has('charge')}),
  def('proliferate','Proliferar',['proliferate']),
  def('sacrifice','Sacrificio',['sacrifice','sacrifice_each_player','sacrifice_other_or_damage'],{matches:(r,c)=>!!c?.devour||!!c?.sacrificeOnTap||r.nodes.some(n=>!!n.sacrifice||!!n.sacrificeSelf||!!n.sacrificeSource||!!n.sacrificeCreature||n.type==='sacrifice_creature')}),
  def('devour','Devorar',[],{matches:(_r,c)=>!!c?.devour}),
  def('graveyard','Cementerio / reanimar',['reanimate','return_from_graveyard','return_lands_from_graveyard','return_all_lands_from_graveyard','play_lands_from_graveyard','move_target_graveyard_card','exile_graveyard'],{matches:(_r,c)=>!!c?.escape||!!c?.flashback}),
  def('exile','Exilio',['exile_creature','exile_graveyard','exile_top_with_permission','exile_source','exile_source_until_end_step','exile_and_return'],{matches:r=>r.nodes.some(n=>n.destination==='exile'||n.operation==='exile')}),
  def('blink','Exiliar y devolver',['exile_and_return','exile_source_until_end_step']),
  def('removal','Destruir / remover',['destroy_creature','destroy_artifact','destroy_enchantment','destroy_land','destroy_nonbasic_land','destroy_damaged_creature','destroy_all_creatures','destroy_all_lands','exile_creature'],{matches:r=>r.effects.has('move_target_permanent')&&r.nodes.some(n=>['destroy','exile'].includes(n.operation))}),
  def('sweeper','Remoción masiva',['destroy_all_creatures','destroy_all_lands'],{matches:r=>r.nodes.some(n=>n.type==='pump_team'&&(n.toughnessMod<0||n.powerMod<0))}),
  def('counterspell','Contrarrestar',['counter','counter_any','counter_ability','counter_unless_pay','counter_non_creature','counter_creature','counter_instant','coin_control_spell']),
  def('redirect','Cambiar objetivos',['redirect_stack_target','exchange_spell_control','coin_control_spell']),
  def('copy','Copiar hechizos / habilidades',['copy_spell','copy_ability']),
  def('control','Cambiar control',['gain_control','gain_control_until_eot','exchange_spell_control','coin_control_spell']),
  def('bounce','Devolver a la mano',['bounce'],{matches:r=>r.effects.has('move_target_permanent')&&r.nodes.some(n=>n.destination==='hand')}),
  def('mana','Producir / acelerar maná',['ramp','search_land','land_mana_add','land_mana_override'],{matches:(r,c)=>!!c?.produces||!!c?.producesOptions?.length||!!c?.manaAbility||!!c?.landManaBonus||r.nodes.some(n=>!!n.produces||!!n.producesOptions?.length)}),
  def('costs','Costes / impuestos',['spell_cost_modifier'],{matches:(_r,c)=>!!c?.alternativeCost||!!c?.additionalCost||!!c?.costModifiers||!!c?.affinity||!!c?.delve||!!c?.convoke||!!c?.kicker}),
  def('land_rules','Tierras / reglas de maná',['animate_land','land_type_add','land_type_set','land_abilities_remove','lands_enter_tapped','lands_dont_untap','land_untap_limit'],{matches:(_r,c)=>!!c?.landManaTrigger||!!c?.landManaBonus||!!c?.enchantKind&&c.enchantKind==='land'}),
  def('aura','Encantos',[],{matches:(_r,c)=>!!c?.auraEffect||!!c?.enchantKind||/\baura\b/i.test(c?.type||'')||!!c?.adjunta}),
  def('equipment','Equipos',['attach_equipment'],{matches:(_r,c)=>!!c?.equipment}),
  def('vehicles','Transportes',['crew_vehicle']),
  def('typal','Sinergias de tipo',['choose_creature_type'],{matches:r=>r.nodes.some(n=>!!n.subtype||!!n.targetSubtype||n.sharedCreatureTypeWithSource===true)}),
  def('pump','Bonificar fuerza / habilidades',['pump','pump_team','team_buff','team_keyword','grant_keyword_temp']),
  def('combat_control','Impedir atacar / bloquear',['prevent_block_this_turn','cant_attack_next_turn','prevent_attack']),
  def('prevention','Prevención / protección',['prevent_damage','fog'],{matches:(r,c)=>r.nodes.some(n=>n.action==='prevent')||[...r.keywords].some(k=>k.startsWith('protection_'))}),
  def('replacement','Efectos de reemplazo',[],{matches:(_r,c)=>!!c?.replacementEffect||!!c?.replacementEffects}),
  def('saga','Crónicas',[],{matches:(_r,c)=>!!c?.saga}),
  def('suspend','En Espera',['add_time_counter_suspended','remove_time_counter_suspended'],{matches:(_r,c)=>!!c?.suspend}),
  def('transform','Transformar',['transform'],{matches:(_r,c)=>!!c?.dfc}),
  def('flashback','Relanzar desde cementerio',[],{matches:(_r,c)=>!!c?.flashback||!!c?.escape}),
  def('convoke','Convocar',[],{matches:(_r,c)=>!!c?.convoke}),
  def('delve','Excavar',[],{matches:(_r,c)=>!!c?.delve}),
  def('kicker','Coste adicional opcional',[],{matches:(_r,c)=>!!c?.kicker}),
  def('coin','Lanzar moneda',['coin_control_spell']),
  def('extra_turn','Turnos extra / terminar turno',['grant_extra_turn','end_turn']),
  def('game_end','Condiciones de final',['declare_match_draw','declare_match_loss','prevent_match_loss','set_minimum_life']),
  def('activated','Habilidades activadas',[],{matches:(_r,c)=>!!c?.activatedAbility||!!c?.activatedAbilities?.length||!!c?.loyaltyAbilities?.length}),
  def('continuous','Efectos continuos',[],{matches:(_r,c)=>!!c?.staticEffect||!!c?.staticEffects||!!c?.replacementEffect||!!c?.replacementEffects||!!c?.landManaBonus}),
  ...[
    ['flying','Vuela'],['trample','Arrolla'],['haste','Apuro'],['vigilance','Alerta'],
    ['reach','Alcance'],['deathtouch','Letal'],['firststrike','Ataca primero'],
    ['doublestrike','Doble golpe'],['menace','Intimida'],['hexproof','Intocable'],
    ['indestructible','Indestructible'],['flash','Destello'],['defender','Defensor']
  ].map(([keyword,label])=>def('keyword_'+keyword,publicKeywordLabel(keyword)||label,[],{keywords:[keyword]})),
  def('ward','Impuesto',[],{matches:r=>[...r.keywords].some(k=>k.startsWith('ward_'))})
]);

export function getCardMechanicTags(card) {
  const rules = collectCardRules(card), result = new Set();
  for (const item of CARD_BROWSER_MECHANICS) {
    if (item.effectTypes.some(type=>rules.effects.has(type)) ||
        (item.keywords||[]).some(keyword=>rules.keywords.has(keyword)) || item.matches?.(rules,card)) result.add(item.key);
  }
  return result;
}

export const CARD_BROWSER_ARCHETYPES = Object.freeze([...ARCHETYPE_IDS,'poison','colorless'].map(key=>({
  key,label:getArchetypeDefinition(key)?.label||key
})));
export function getCardArchetypes(card) {
  if(!card||typeof card!=='object')return new Set();
  const profile=inferCardDeckProfile(card,{bot3:true});
  const result=new Set(profile.themes||[]), roles=new Set(profile.roles||[]);
  if (result.has('spells')&&(result.has('aggro')||roles.has('selection')||roles.has('broadInteraction'))&&Number(profile.mv)<=4) result.add('tempo');
  const mechanics=getCardMechanicTags(card);
  if(mechanics.has('poison'))result.add('poison');
  if(mechanics.has('devour')||mechanics.has('sacrifice'))result.add('sacrifice');
  if(mechanics.has('tokens'))result.add('tokens');
  if(mechanics.has('counters'))result.add('counters');
  if(mechanics.has('mana')&&!String(card?.type||'').includes('Tierra'))result.add('ramp');
  if(/\{C\}/.test(card?.manaCost||'')||card?.produces==='C'||card?.manaAbility?.produces?.includes('C'))result.add('colorless');
  return result;
}

export function cardMatchesTaxonomyFilter(card, activeArchetypes=new Set(), activeMechanics=new Set()) {
  const archetypes=activeArchetypes.size?getCardArchetypes(card):null;
  const mechanics=activeMechanics.size?getCardMechanicTags(card):null;
  return (!archetypes||[...activeArchetypes].some(key=>archetypes.has(key)))&&
    (!mechanics||[...activeMechanics].some(key=>mechanics.has(key)));
}

export function cardFilterColors(card) {
  const allowed=new Set(['W','U','B','R','G','C']);
  const land=/tierra|land/i.test(String(card?.type||''));
  const source=land?normalizeManaAbility(card)?.options||[]:Array.isArray(card?.colors)?card.colors:[];
  const colors=[...new Set(source.map(value=>String(value).toUpperCase()).filter(value=>allowed.has(value)))];
  return colors.length?colors:['C'];
}
