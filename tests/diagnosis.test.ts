import { describe, expect, it } from 'vitest';
import { classifyWordStructure, diagnoseSpellingErrors } from '../src/core/diagnosis';
import { emptyLearnerData, LearningEngine } from '../src/core/learning/engine';
import { mergeLearnerData } from '../src/core/learning/merge';
import { buildPrescriptionLevel } from '../src/core/progress';

describe('v8.0 spelling error diagnosis & prescription', () => {
  it('classifies linguistic word patterns accurately', () => {
    expect(classifyWordStructure('different')).toContain('double-letter');
    expect(classifyWordStructure('station')).toContain('suffix-ending');
    expect(classifyWordStructure('knife')).toContain('silent-letter');
    expect(classifyWordStructure('weather')).toContain('vowel-team');
    expect(classifyWordStructure('environment')).toContain('long-syllable');
  });

  it('detects transposition & double-letter mistakes from real typed samples', () => {
    const engine = new LearningEngine(emptyLearnerData(1000));
    engine.recordMistake('friend', 'friend', 'freind', 1100);
    engine.recordMistake('different', 'different', 'diferent', 1200);
    engine.recordMistake('apple', 'apple', 'aple', 1300);

    const report = diagnoseSpellingErrors(engine);
    expect(report.totalAnalyzed).toBe(3);
    expect(report.hasTypedSamples).toBe(true);
    expect(report.patterns.some((p) => p.id === 'double-letter')).toBe(true);
    expect(report.patterns.some((p) => p.id === 'transposition')).toBe(true);
    expect(report.prescriptionWordIds.length).toBeGreaterThanOrEqual(2);

    const rxLvl = buildPrescriptionLevel(engine, report.prescriptionWordIds, report.patterns[0].title);
    expect(rxLvl).not.toBeNull();
    expect(rxLvl!.mode).toBe('spell');
  });

  it('merges mistakes losslessly across devices', () => {
    const a = emptyLearnerData(1000);
    const b = emptyLearnerData(1000);
    a.mistakes = [{ wordId: 'apple', target: 'apple', typed: 'aple', at: 100 }];
    b.mistakes = [
      { wordId: 'apple', target: 'apple', typed: 'aple', at: 100 },
      { wordId: 'friend', target: 'friend', typed: 'freind', at: 200 },
    ];
    const merged = mergeLearnerData(a, b);
    expect(merged.mistakes?.length).toBe(2);
  });
});
