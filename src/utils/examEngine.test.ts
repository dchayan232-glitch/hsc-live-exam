import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialLiveExamState,
  lockAnswerOption,
  tickLiveExam,
  submitLiveExam,
  buildExamReport,
  parseAndValidateExamJson,
  toBanglaDigits,
  formatClock,
  formatDurationLabelBn,
  getOverallExamSeconds,
  QUESTION_BASE_SECONDS,
} from './examEngine';
import type { ExamDocument } from '../types/exam';

function makeMockExam(count = 30, subject = 'Physics'): ExamDocument {
  const diffs = ['সহজ', 'মধ্যম', 'কঠিন'] as const;
  return {
    id: 'test-physics-1',
    subject,
    examTitle: 'পদার্থবিজ্ঞান ১ম পত্র — অধ্যায় ২: ভেক্টর',
    isActive: true,
    sourceType: 'seed',
    questionCount: count,
    createdBy: 'seed',
    questions: Array.from({ length: count }, (_, i) => ({
      id: i + 1,
      topic: i % 2 === 0 ? 'ভেক্টর বিভাজন' : 'ডট ও ক্রস গুণন',
      difficulty: diffs[i % 3],
      source: 'তপন স্যার',
      question: `প্রশ্ন ${i + 1}`,
      options: ['অপশন ক', 'অপশন খ', 'অপশন গ', 'অপশন ঘ'],
      answer: i % 4,
      explanation: `ব্যাখ্যা ${i + 1}`,
    })),
  };
}

test('Bangla digit conversion, clock formatting, and dynamic exam durations', () => {
  assert.equal(toBanglaDigits(2026), '২০২৬');
  assert.equal(toBanglaDigits('04:15'), '০৪:১৫');
  assert.equal(QUESTION_BASE_SECONDS, 30);
  assert.equal(getOverallExamSeconds(30), 900);
  assert.equal(getOverallExamSeconds(100), 3000);
  assert.equal(getOverallExamSeconds(200), 6000);
  assert.equal(formatClock(3000), '50:00');
  assert.equal(formatClock(6000), '100:00');
  assert.equal(formatClock(30), '00:30');
  assert.equal(formatDurationLabelBn(3000), '৫০ মিনিট');
  assert.equal(formatDurationLabelBn(6000), '১০০ মিনিট');
});

test('One-time option lock carries unused seconds (out of 30s) into Bonus Time Bank and blocks edits', () => {
  const totalExpected = getOverallExamSeconds(30); // 900s = 15:00
  let state = createInitialLiveExamState(30);
  assert.equal(state.overallRemainingSec, totalExpected);

  // Spend 12 seconds on question 0 -> 18 seconds left
  for (let s = 0; s < 12; s++) {
    state = tickLiveExam(state);
  }
  assert.equal(state.attempts[0].remainingSec, QUESTION_BASE_SECONDS - 12);
  assert.equal(state.overallRemainingSec, totalExpected - 12);

  // Lock answer option 2
  state = lockAnswerOption(state, 0, 2);
  assert.equal(state.attempts[0].selectedOption, 2);
  assert.equal(state.attempts[0].remainingSec, 0);
  assert.equal(state.bonusBankSec, 18);
  assert.equal(state.totalBankEarnedSec, 18);

  // Attempt to change answer -> MUST stay locked at 2
  const attemptedChange = lockAnswerOption(state, 0, 1);
  assert.equal(attemptedChange.attempts[0].selectedOption, 2);
  assert.equal(attemptedChange.bonusBankSec, 18);
});

test('Bonus Time Bank sustains unanswered question past 30s before expiring and auto-advancing', () => {
  let state = createInitialLiveExamState(3);
  assert.equal(state.overallRemainingSec, 90);
  // Answer Q0 after 25s -> +5s into Bonus Bank
  for (let s = 0; s < 25; s++) state = tickLiveExam(state);
  state = lockAnswerOption(state, 0, 0);
  assert.equal(state.bonusBankSec, 5);

  // Move to Q1
  state = { ...state, currentIndex: 1 };
  // Tick 30s on Q1 -> Q1 own timer hits 0, bonusBank still 5 so NOT expired yet
  for (let s = 0; s < 30; s++) state = tickLiveExam(state);
  assert.equal(state.attempts[1].remainingSec, 0);
  assert.equal(state.attempts[1].expired, false);
  assert.equal(state.bonusBankSec, 5);

  // Tick 3 more seconds -> draws from bonusBank (down to 2)
  for (let s = 0; s < 3; s++) state = tickLiveExam(state);
  assert.equal(state.bonusBankSec, 2);
  assert.equal(state.attempts[1].bankUsedSec, 3);
  assert.equal(state.attempts[1].expired, false);

  // Tick 2 final seconds -> bonusBank hits 0, Q1 expires & auto-advances to Q2
  state = tickLiveExam(state);
  state = tickLiveExam(state);
  assert.equal(state.bonusBankSec, 0);
  assert.equal(state.attempts[1].expired, true);
  assert.equal(state.currentIndex, 2);
});

test('Overall timer reaching zero triggers automatic submission', () => {
  let state = createInitialLiveExamState(5);
  state = { ...state, overallRemainingSec: 1 };
  state = tickLiveExam(state);
  assert.equal(state.overallRemainingSec, 0);
  assert.equal(state.submitted, true);
  assert.equal(state.autoSubmitted, true);
});

test('buildExamReport computes exact score, percentage, topic stats, dynamic time used, and Apps Script payload', () => {
  const exam = makeMockExam(4);
  let state = createInitialLiveExamState(4); // 4 * 30s = 120s
  // Simulate 15s elapsed
  for (let s = 0; s < 15; s++) state = tickLiveExam(state);
  // Q0 answer=0 -> choose 0 (correct)
  state = lockAnswerOption(state, 0, 0);
  // Q1 answer=1 -> choose 1 (correct)
  state = lockAnswerOption(state, 1, 1);
  // Q2 answer=2 -> choose 3 (wrong)
  state = lockAnswerOption(state, 2, 3);
  // Q3 unanswered
  state = submitLiveExam(state, false);

  const report = buildExamReport(
    exam,
    { studentName: 'তানভীর আহমেদ', studentRoll: 'HSC-26-104' },
    state
  );

  assert.equal(report.correct, 2);
  assert.equal(report.wrong, 1);
  assert.equal(report.unanswered, 1);
  assert.equal(report.score, 2);
  assert.equal(report.percentage, 50);
  assert.equal(report.totalTimeUsedSec, 15);
  assert.equal(report.topicStats.length, 2);
  assert.equal(report.revisionTips.length >= 2, true);
  assert.deepEqual(report.webhookPayload, {
    subject: exam.examTitle,
    studentName: 'তানভীর আহমেদ',
    studentRoll: 'HSC-26-104',
    score: 2,
    percentage: 50,
    correct: 2,
    wrong: 1,
    unanswered: 1,
  });
});

test('parseAndValidateExamJson accepts arbitrary subjects and 100 or 200+ questions without cap', () => {
  const generateQuestions = (count: number) =>
    Array.from({ length: count }, (_, idx) => ({
      id: idx + 1,
      topic: `টপিক ${(idx % 5) + 1}`,
      difficulty: idx % 3 === 0 ? 'সহজ' : idx % 3 === 1 ? 'মধ্যম' : 'কঠিন',
      source: 'মডেল টেস্ট',
      question: `নমুনা প্রশ্ন #${idx + 1}?`,
      options: ['ক', 'খ', 'গ', 'ঘ'],
      answer: idx % 4,
      explanation: `ব্যাখ্যা #${idx + 1}`,
    }));

  const custom100Json = JSON.stringify({
    subject: 'English 1st Paper',
    examTitle: 'HSC English Special Model Test (100 MCQs)',
    questions: generateQuestions(100),
  });
  const res100 = parseAndValidateExamJson(custom100Json);
  assert.equal(res100.ok, true);
  if (res100.ok) {
    assert.equal(res100.data.subject, 'English 1st Paper');
    assert.equal(res100.data.questions.length, 100);
    assert.equal(getOverallExamSeconds(res100.data.questions.length), 3000);
  }

  const custom200Json = JSON.stringify({
    subject: 'সাধারণ জ্ঞান',
    examTitle: 'ভর্তি প্রস্তুতি মেগা টেস্ট (২০০ প্রশ্ন)',
    questions: generateQuestions(200),
  });
  const res200 = parseAndValidateExamJson(custom200Json);
  assert.equal(res200.ok, true);
  if (res200.ok) {
    assert.equal(res200.data.subject, 'সাধারণ জ্ঞান');
    assert.equal(res200.data.questions.length, 200);
    assert.equal(getOverallExamSeconds(res200.data.questions.length), 6000);
  }

  const badAnswer = parseAndValidateExamJson(
    JSON.stringify({
      subject: 'English',
      examTitle: 'Test',
      questions: [
        {
          id: 1,
          topic: 'T',
          difficulty: 'সহজ',
          source: 'S',
          question: 'Q?',
          options: ['A', 'B', 'C', 'D'],
          answer: 5,
          explanation: 'E',
        },
      ],
    })
  );
  assert.equal(badAnswer.ok, false);

  const emptySubject = parseAndValidateExamJson(
    JSON.stringify({
      subject: '   ',
      examTitle: 'Test',
      questions: [
        {
          id: 1,
          topic: 'T',
          difficulty: 'সহজ',
          source: 'S',
          question: 'Q?',
          options: ['A', 'B', 'C', 'D'],
          answer: 0,
          explanation: 'E',
        },
      ],
    })
  );
  assert.equal(emptySubject.ok, false);

  const invalidNeg = parseAndValidateExamJson(
    JSON.stringify({
      subject: 'Physics',
      examTitle: 'Test Neg',
      negativeMarking: 1.5,
      questions: [
        {
          id: 1,
          topic: 'T',
          difficulty: 'সহজ',
          source: 'S',
          question: 'Q?',
          options: ['A', 'B', 'C', 'D'],
          answer: 0,
          explanation: 'E',
        },
      ],
    })
  );
  assert.equal(invalidNeg.ok, false);
});

test('buildExamReport applies 0.25 and 0.5 negative marking penalties accurately', () => {
  // 4 questions: Q0 correct, Q1 wrong, Q2 wrong, Q3 unanswered -> correct=1, wrong=2, unanswered=1
  const exam025: ExamDocument = { ...makeMockExam(4), negativeMarking: 0.25 };
  let state025 = createInitialLiveExamState(4);
  state025 = lockAnswerOption(state025, 0, 0); // correct (answer=0)
  state025 = lockAnswerOption(state025, 1, 0); // wrong (answer=1)
  state025 = lockAnswerOption(state025, 2, 0); // wrong (answer=2)
  state025 = submitLiveExam(state025, false);

  const report025 = buildExamReport(
    exam025,
    { studentName: 'সাব্বির', studentRoll: '101' },
    state025
  );
  assert.equal(report025.negativeMarking, 0.25);
  assert.equal(report025.negativeDeduction, 0.5);
  assert.equal(report025.score, 0.5);
  assert.equal(report025.percentage, 12.5);
  assert.equal(report025.webhookPayload.score, 0.5);

  const exam05: ExamDocument = { ...makeMockExam(4), negativeMarking: 0.5 };
  const report05 = buildExamReport(
    exam05,
    { studentName: 'সাব্বির', studentRoll: '101' },
    state025
  );
  assert.equal(report05.negativeMarking, 0.5);
  assert.equal(report05.negativeDeduction, 1);
  assert.equal(report05.score, 0);
  assert.equal(report05.percentage, 0);
});

