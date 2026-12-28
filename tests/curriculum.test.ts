import { describe, expect, it } from 'vitest';
import { COURSES, coursesForRoute, getCourse } from '../src/core/content/levels';
import { CONFUSABLE_DRILLS, WORDFORM_DRILLS, pickExamDrills } from '../src/core/content/exam-drills';
import { PHONICS_DRILLS, PHRASE_DRILLS } from '../src/core/content/phrases-phonics';
import { wordById, WORDS } from '../src/core/content/words';
import { placementLabel, placementStart } from '../src/core/placement';
import { createRng } from '../src/core/rng';

describe('v6.1 课程体系与专项题库完整性', () => {
  it('剑桥路线完整覆盖 Starters → Movers → Flyers → KET → PET', () => {
    const ids = coursesForRoute('cambridge').map((c) => c.id);
    expect(ids).toEqual(['yle-starters', 'yle-movers', 'yle-flyers', 'ket', 'pet']);
    expect(getCourse('yle-flyers').units.length).toBeGreaterThanOrEqual(30);
    expect(placementStart(2)).toEqual({ course: 'yle-flyers', unit: 0 });
    expect(placementLabel(2)).toBe('剑桥 Flyers');
  });

  it('人教版路线完整覆盖小学 3A–6B（8 册 48 单元）+ 2024–2026 新版初中 7A–9B（6 册 52 单元）', () => {
    const pep = coursesForRoute('pep');
    expect(pep.map((c) => c.id)).toEqual([
      'pep-3a',
      'pep-3b',
      'pep-4a',
      'pep-4b',
      'pep-5a',
      'pep-5b',
      'pep-6a',
      'pep-6b',
      'pep-7a',
      'pep-7b',
      'pep-8a',
      'pep-8b',
      'pep-9a',
      'pep-9b',
    ]);
    const totalUnits = pep.reduce((sum, c) => sum + c.units.length, 0);
    expect(totalUnits).toBe(100);
  });

  it('所有课程单元里的每个单词均已在 WORDS 中定义且无空词', () => {
    const missing: string[] = [];
    for (const c of COURSES) {
      for (const u of c.units) {
        expect(u.words.length, `${c.id}:${u.title}`).toBeGreaterThanOrEqual(5);
        for (const wId of u.words) {
          try {
            const w = wordById(wId);
            expect(w.zh.length, wId).toBeGreaterThan(0);
          } catch {
            missing.push(`${c.id}:${wId}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
    expect(WORDS.length).toBeGreaterThan(3950);
  });

  it('专项特训 4 大模块扩容至 200+ 题且选项均有效', () => {
    expect(CONFUSABLE_DRILLS.length).toBeGreaterThanOrEqual(50);
    expect(WORDFORM_DRILLS.length).toBeGreaterThanOrEqual(60);
    expect(PHRASE_DRILLS.length).toBeGreaterThanOrEqual(50);
    expect(PHONICS_DRILLS.length).toBeGreaterThanOrEqual(40);
    const total =
      CONFUSABLE_DRILLS.length +
      WORDFORM_DRILLS.length +
      PHRASE_DRILLS.length +
      PHONICS_DRILLS.length;
    expect(total).toBeGreaterThanOrEqual(200);

    const rng = createRng(42);
    for (const mode of ['confusable', 'wordform', 'phrases', 'phonics'] as const) {
      const sample = pickExamDrills(mode, 10, rng);
      expect(sample.length).toBe(10);
      for (const item of sample) {
        expect(item.options.length).toBe(4);
        expect(new Set(item.options).size, item.prompt).toBe(4);
        expect(item.answer).toBeGreaterThanOrEqual(0);
        expect(item.answer).toBeLessThan(4);
      }
    }
  });
});
