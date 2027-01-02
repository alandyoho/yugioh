// Per-card handlers: what a card does, for cards whose wording the text reader
// (card-actions.js parseActions) doesn't read and that no other card shares.
//
// A handler stands in for the card's text. It is one of:
//   { text }             the card's effects in wording the reader does read (the usual case: the
//                        same steps, the same timing words, just phrased the common way)
//   { effects }          effect objects written out (parseActions' own shape), for steps no
//                        wording gives
//   { text, effects }    both: the effects read from text, then the written ones
// and, optionally,
//   { keepText: true }   also read the card's own text, and add the handler's effects to what it
//                        reads (for a card where only one sentence needs help); `covers` lists
//                        the sentences (regexes) the handler stands in for.
//
// Every handler is checked by test/card-handlers.test.js: its text must read with nothing left
// over. Add a board test there for anything with a new step.
import BATCH33_TOP from './batch33-top.js';
import BATCH32_TOP from './batch32-top.js';
import BATCH31_TOP from './batch31-top.js';
import BATCH30_TOP from './batch30-top.js';
import BATCH29_TOP from './batch29-top.js';
import BATCH28_TOP from './batch28-top.js';
import BATCH27_TOP from './batch27-top.js';
import BATCH26_TOP from './batch26-top.js';
import BATCH25_TOP from './batch25-top.js';
import BATCH24_TOP from './batch24-top.js';
import batch23 from './batch23-top.js';
import BATCH22_TOP from './batch22-top.js';
import BATCH21_TOP from './batch21-top.js';
import BATCH20_TOP from './batch20-top.js';
import BATCH19_TOP from './batch19-top.js';
import BATCH18_TOP from './batch18-top.js';
import BATCH17_TOP from './batch17-top.js';
import BATCH16_PIECES from './batch16-pieces.js';
import BATCH15_TOP from './batch15-top.js';
import BATCH14_SOLO from './batch14-solo.js';
import SPELLS from './spells.js';
import TRAPS from './traps.js';
import MONSTERS from './monsters.js';
import BATCH1_SPELLS from './batch1-spells.js';
import BATCH1_TRAPS from './batch1-traps.js';
import BATCH1_MONSTERS from './batch1-monsters.js';
import BATCH1_EXTRA from './batch1-extra.js';
import BATCH2_DECKS from './batch2-decks.js';
import BATCH2_MONSTERS_B from './batch2-monstersB.js';
import BATCH2_TRAPS from './batch2-traps.js';
import BATCH2_MONSTERS_A from './batch2-monstersA.js';
import BATCH2_SPELLS from './batch2-spells.js';
import BATCH2_EXTRA from './batch2-extra.js';
import BATCH3_RULES from './batch3-rules.js';
import BATCH8_TOP from './batch8-top.js';
import BATCH13_TOP from './batch13-top.js';
import BATCH12_TOP from './batch12-top.js';
import BATCH11_DECKS from './batch11-decks.js';
import BATCH11_STATS from './batch11-stats.js';
import BATCH10_STEPS from './batch10-steps.js';
import BATCH37_TOP from './batch37-top.js';
import BATCH38_TOP from './batch38-top.js';
import BATCH60_TOP from './batch60-top.js';
import BATCH61_TOP from './batch61-top.js';
import BATCH62_TOP from './batch62-top.js';
import BATCH63_TOP from './batch63-top.js';
import BATCH64_TOP from './batch64-top.js';
import BATCH65_TOP from './batch65-top.js';
import BATCH66_TOP from './batch66-top.js';
import BATCH67_TOP from './batch67-top.js';
import BATCH68_TOP from './batch68-top.js';
import BATCH69_TOP from './batch69-top.js';
import BATCH70_TOP from './batch70-top.js';
import BATCH71_TOP from './batch71-top.js';
import BATCH72_TOP from './batch72-top.js';
import BATCH73_TOP from './batch73-top.js';
import BATCH74_TOP from './batch74-top.js';
import BATCH75_TOP from './batch75-top.js';
import BATCH76_TOP from './batch76-top.js';
import BATCH77_TOP from './batch77-top.js';
import BATCH78_TOP from './batch78-top.js';
import BATCH79_TOP from './batch79-top.js';
import BATCH80_TOP from './batch80-top.js';
import BATCH83_TOP from './batch83-top.js';
import BATCH89_TOP from './batch89-top.js';
import BATCH90_TOP from './batch90-top.js';
import BATCH91_TOP from './batch91-top.js';
import BATCH92_TOP from './batch92-top.js';
import BATCH93_TOP from './batch93-top.js';
import BATCH94_TOP from './batch94-top.js';
import BATCH95_TOP from './batch95-top.js';
import BATCH96_TOP from './batch96-top.js';
import BATCH97_TOP from './batch97-top.js';
import BATCH98_TOP from './batch98-top.js';
import BATCH99_TOP from './batch99-top.js';
import BATCH100_TOP from './batch100-top.js';
import BATCH101_TOP from './batch101-top.js';
import BATCH102_TOP from './batch102-top.js';
import BATCH103_TOP from './batch103-top.js';
import BATCH105_TOP from './batch105-top.js';
import BATCH106_TOP from './batch106-top.js';
import BATCH107_TOP from './batch107-top.js';
import BATCH108_TOP from './batch108-top.js';
import BATCH109_TOP from './batch109-top.js';
import BATCH110_TOP from './batch110-top.js';
import BATCH111_TOP from './batch111-top.js';
import BATCH112_TOP from './batch112-top.js';
import BATCH113_TOP from './batch113-top.js';
import BATCH114_TOP from './batch114-top.js';
import BATCH115_TOP from './batch115-top.js';
import BATCH116_TOP from './batch116-top.js';
import BATCH117_TOP from './batch117-top.js';
import BATCH118_TOP from './batch118-top.js';
import BATCH119_TOP from './batch119-top.js';
import BATCH120_TOP from './batch120-top.js';
import BATCH121_TOP from './batch121-top.js';
import BATCH122_TOP from './batch122-top.js';
import batch132 from './batch132-top.js';
import batch133 from './batch133-top.js';
import batch134 from './batch134-top.js';
import batch135 from './batch135-top.js';
import batch136 from './batch136-top.js';
import batch137 from './batch137-top.js';
import batch143 from './batch143-top.js';
import batch144 from './batch144-top.js';
import batch145 from './batch145-top.js';
import batch146 from './batch146-top.js';
import batch147 from './batch147-top.js';
import batch151 from './batch151-top.js';
import batch152 from './batch152-top.js';
import batch153 from './batch153-top.js';
import batch154 from './batch154-top.js';
import batch150 from './batch150-top.js';
import batch149 from './batch149-top.js';
import batch148 from './batch148-top.js';
import batch138 from './batch138-top.js';
import batch139 from './batch139-top.js';
import batch140 from './batch140-top.js';
import batch141 from './batch141-top.js';
import batch142 from './batch142-top.js';
import batch131 from './batch131-top.js';
import batch130 from './batch130-top.js';
import batch129 from './batch129-top.js';
import batch128 from './batch128-top.js';
import batch127 from './batch127-top.js';
import BATCH126_TOP from './batch126-top.js';
import BATCH125_TOP from './batch125-top.js';
import BATCH124_TOP from './batch124-top.js';
import BATCH123_TOP from './batch123-top.js';
import BATCH104_TOP from './batch104-top.js';
import BATCH88_TOP from './batch88-top.js';
import BATCH87_TOP from './batch87-top.js';
import BATCH86_TOP from './batch86-top.js';
import BATCH85_TOP from './batch85-top.js';
import BATCH84_TOP from './batch84-top.js';
import BATCH82_TOP from './batch82-top.js';
import BATCH81_TOP from './batch81-top.js';
import BATCH59_TOP from './batch59-top.js';
import BATCH58_TOP from './batch58-top.js';
import BATCH57_TOP from './batch57-top.js';
import BATCH56_TOP from './batch56-top.js';
import BATCH55_TOP from './batch55-top.js';
import BATCH54_TOP from './batch54-top.js';
import BATCH53_TOP from './batch53-top.js';
import BATCH52_TOP from './batch52-top.js';
import BATCH51_TOP from './batch51-top.js';
import BATCH50_TOP from './batch50-top.js';
import BATCH49_TOP from './batch49-top.js';
import BATCH48_TOP from './batch48-top.js';
import BATCH47_TOP from './batch47-top.js';
import BATCH46_TOP from './batch46-top.js';
import BATCH45_TOP from './batch45-top.js';
import BATCH44_TOP from './batch44-top.js';
import BATCH43_TOP from './batch43-top.js';
import BATCH42_TOP from './batch42-top.js';
import BATCH41_TOP from './batch41-top.js';
import BATCH40_TOP from './batch40-top.js';
import BATCH39_TOP from './batch39-top.js';
import BATCH36_TOP from './batch36-top.js';
import BATCH35_TOP from './batch35-top.js';
import BATCH34_TOP from './batch34-top.js';
import BATCH9_CLASSICS from './batch9-classics.js';
import BATCH9_XYZ from './batch9-xyz.js';
import BATCH9_TOP from './batch9-top.js';
import BATCH9_WHEN from './batch9-when.js';
import BATCH9_RESPOND from './batch9-respond.js';
import BATCH9_LASTING from './batch9-lasting.js';
import BATCH9_PHASES from './batch9-phases.js';
import BATCH9_SUMMONPROC from './batch9-summonproc.js';
import BATCH7_JOINED from './batch7-joined.js';
import BATCH7_MONSTERSA from './batch7-monstersA.js';
import BATCH7_MONSTERSB from './batch7-monstersB.js';
import BATCH7_SPELLTRAPS from './batch7-spelltraps.js';
import BATCH6_EXTRA from './batch6-extra.js';
import BATCH6_MONSTERS_A from './batch6-monstersA.js';
import BATCH6_MONSTERS_B from './batch6-monstersB.js';
import BATCH6_SPELLTRAPS_A from './batch6-spelltrapsA.js';
import BATCH6_SPELLTRAPS_B from './batch6-spelltrapsB.js';
import BATCH5_SPELLTRAPS from './batch5-spelltraps.js';
import BATCH5_MONSTERS_A from './batch5-monstersA.js';
import BATCH5_MONSTERS_B from './batch5-monstersB.js';
import BATCH5_EXTRA from './batch5-extra.js';
import BATCH4_MONSTERS_A from './batch4-monstersA.js';
import BATCH4_MONSTERS_B from './batch4-monstersB.js';
import BATCH4_SPELLTRAPS from './batch4-spelltraps.js';
import BATCH4_EXTRA from './batch4-extra.js';

export const HANDLERS = { ...batch154, ...batch153, ...batch152, ...batch151, ...batch150, ...batch149, ...batch148, ...batch147, ...batch146, ...batch145, ...batch144, ...batch143, ...batch142, ...batch141, ...batch140, ...batch139, ...batch138, ...batch137, ...batch136, ...batch135, ...batch134, ...batch133, ...batch132, ...batch131, ...batch130, ...batch129, ...batch128, ...batch127, ...BATCH126_TOP, ...BATCH125_TOP, ...BATCH124_TOP, ...BATCH123_TOP, ...BATCH122_TOP, ...BATCH121_TOP, ...BATCH120_TOP, ...BATCH119_TOP, ...BATCH118_TOP, ...BATCH117_TOP, ...BATCH116_TOP, ...BATCH115_TOP, ...BATCH114_TOP, ...BATCH113_TOP, ...BATCH112_TOP, ...BATCH111_TOP, ...BATCH110_TOP, ...BATCH109_TOP, ...BATCH108_TOP, ...BATCH107_TOP, ...BATCH106_TOP, ...BATCH105_TOP, ...BATCH104_TOP, ...BATCH103_TOP, ...BATCH102_TOP, ...BATCH101_TOP, ...BATCH100_TOP, ...BATCH99_TOP, ...BATCH98_TOP, ...BATCH97_TOP, ...BATCH96_TOP, ...BATCH95_TOP, ...BATCH94_TOP, ...BATCH93_TOP, ...BATCH92_TOP, ...BATCH91_TOP, ...BATCH90_TOP, ...BATCH89_TOP, ...BATCH88_TOP, ...BATCH87_TOP, ...BATCH86_TOP, ...BATCH85_TOP, ...BATCH84_TOP, ...BATCH83_TOP, ...BATCH82_TOP, ...BATCH81_TOP, ...BATCH80_TOP, ...BATCH79_TOP, ...BATCH78_TOP, ...BATCH77_TOP, ...BATCH76_TOP, ...BATCH75_TOP, ...BATCH74_TOP, ...BATCH73_TOP, ...BATCH72_TOP, ...BATCH71_TOP, ...BATCH70_TOP, ...BATCH69_TOP, ...BATCH68_TOP, ...BATCH67_TOP, ...BATCH66_TOP, ...BATCH65_TOP, ...BATCH64_TOP, ...BATCH63_TOP, ...BATCH62_TOP, ...BATCH61_TOP,
  ...BATCH60_TOP, ...BATCH59_TOP, ...BATCH58_TOP, ...BATCH57_TOP, ...BATCH56_TOP, ...BATCH55_TOP, ...BATCH54_TOP, ...BATCH53_TOP, ...BATCH52_TOP, ...BATCH51_TOP, ...BATCH50_TOP, ...BATCH49_TOP, ...BATCH48_TOP, ...BATCH47_TOP, ...BATCH46_TOP, ...BATCH45_TOP, ...BATCH44_TOP, ...BATCH43_TOP, ...BATCH42_TOP, ...BATCH41_TOP, ...BATCH40_TOP, ...BATCH39_TOP, ...BATCH38_TOP, ...BATCH37_TOP, ...BATCH36_TOP, ...BATCH35_TOP, ...BATCH34_TOP, ...BATCH33_TOP,
  ...BATCH32_TOP, ...BATCH31_TOP, ...BATCH30_TOP, ...BATCH29_TOP, ...BATCH28_TOP, ...BATCH27_TOP, ...BATCH26_TOP, ...BATCH25_TOP, ...BATCH24_TOP, ...batch23, ...BATCH22_TOP, ...BATCH21_TOP, ...BATCH20_TOP, ...BATCH19_TOP, ...BATCH18_TOP, ...BATCH17_TOP, ...BATCH16_PIECES, ...BATCH15_TOP, ...BATCH14_SOLO, ...BATCH13_TOP, ...BATCH12_TOP, ...BATCH11_DECKS, ...BATCH11_STATS, ...BATCH10_STEPS, ...BATCH9_CLASSICS, ...BATCH9_XYZ, ...BATCH9_TOP, ...BATCH9_WHEN, ...BATCH9_RESPOND, ...BATCH9_LASTING, ...BATCH9_PHASES, ...BATCH9_SUMMONPROC, ...BATCH8_TOP, ...BATCH7_JOINED, ...BATCH7_MONSTERSA, ...BATCH7_MONSTERSB, ...BATCH7_SPELLTRAPS, ...BATCH6_EXTRA, ...BATCH6_MONSTERS_A, ...BATCH6_MONSTERS_B, ...BATCH6_SPELLTRAPS_A, ...BATCH6_SPELLTRAPS_B, ...BATCH5_SPELLTRAPS, ...BATCH5_MONSTERS_A, ...BATCH5_MONSTERS_B, ...BATCH5_EXTRA, ...BATCH4_MONSTERS_A, ...BATCH4_MONSTERS_B, ...BATCH4_SPELLTRAPS, ...BATCH4_EXTRA, ...BATCH2_DECKS, ...BATCH2_MONSTERS_B, ...BATCH2_TRAPS, ...BATCH2_MONSTERS_A, ...BATCH2_SPELLS, ...BATCH2_EXTRA, ...BATCH3_RULES, ...BATCH1_SPELLS, ...BATCH1_TRAPS, ...BATCH1_MONSTERS, ...BATCH1_EXTRA, ...SPELLS, ...TRAPS, ...MONSTERS };

export const handlerOf = (card) => (card && !card.handled && Object.prototype.hasOwnProperty.call(HANDLERS, card.name) ? HANDLERS[card.name] : null);
