import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialLiveExamState,
  lockAnswerOption,
  lockTrueFalseStem,
  tickLiveExam,
  submitLiveExam,
  buildExamReport,
  parseAndValidateExamJson,
  toBanglaDigits,
  formatClock,
  formatDurationLabelBn,
  getOverallExamSeconds,
  QUESTION_BASE_SECONDS,
  BANGLA_OPTION_LABELS,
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

test('parseAndValidateExamJson accepts underline HTML/Markdown, letter/Bangla answers, object options, and long formatted passages', () => {
  const longPassage = '<u>Read the passage</u> carefully. ' + 'Word '.repeat(600);
  const res = parseAndValidateExamJson(
    JSON.stringify({
      subject: 'English',
      examTitle: 'Grammar & Comprehension with Underlined Clauses',
      questions: [
        {
          id: 1,
          question: `${longPassage}\nWhich part is __underlined__?`,
          options: { A: '<u>Noun clause</u>', B: 'Adverb', C: 'Verb', D: 'Preposition' },
          answer: 'A',
          explanation: '<b>Explanation:</b> It functions as a <u>noun clause</u>.',
        },
        {
          id: 2,
          question: 'রাসায়নিক সংকেত H<sub>2</sub>O এর নাম কী?',
          options: ['পানি', 'হাইড্রোজেন পারঅক্সাইড', 'অ্যামোনিয়া', 'মিথেন'],
          answer: 'ক',
        },
      ],
    })
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.questions.length, 2);
    assert.equal(res.data.questions[0].answer, 0);
    assert.equal(res.data.questions[0].options[0], '<u>Noun clause</u>');
    assert.equal(res.data.questions[1].answer, 0);
    assert.match(res.data.questions[0].question, /__underlined__/);
  }
});

test('parseAndValidateExamJson and exam engine support 4/5/6 options, SBA, binary True/False, and multi-stem True/False', () => {
  assert.deepEqual([...BANGLA_OPTION_LABELS], ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ']);

  const parsed = parseAndValidateExamJson(
    JSON.stringify({
      subject: 'Medical Biology',
      examTitle: 'SBA, 5/6 Options & True/False Mixed Test',
      negativeMarking: 0.25,
      questions: [
        {
          type: 'sba',
          question: 'Which enzyme initiates starch digestion in the mouth?',
          options: ['Pepsin', 'Trypsin', 'Ptyalin', 'Lipase', 'Maltase'],
          answer: 'E',
          explanation: 'Test 5-option SBA with answer E (index 4).',
        },
        {
          question: 'Choose the 6th option (F) in a 6-option MCQ:',
          options: { A: 'Opt 1', B: 'Opt 2', C: 'Opt 3', D: 'Opt 4', E: 'Opt 5', F: 'Opt 6' },
          answer: 'চ',
        },
        {
          type: 'true_false',
          question: 'Hemoglobin contains ferrous iron (Fe²⁺).',
          answer: true,
        },
        {
          type: 'tf',
          question: 'Regarding human heart chambers:',
          options: [
            'Right atrium receives deoxygenated blood',
            'Left ventricle pumps to pulmonary trunk',
            'Mitral valve guards left AV orifice',
            'SA node is located in left atrium',
            'Aortic valve is semilunar',
          ],
          answers: 'TFTTF',
        },
      ],
    })
  );

  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.data.questions.length, 4);
  assert.equal(parsed.data.questions[0].questionType, 'sba');
  assert.equal(parsed.data.questions[0].options.length, 5);
  assert.equal(parsed.data.questions[0].answer, 4);

  assert.equal(parsed.data.questions[1].options.length, 6);
  assert.equal(parsed.data.questions[1].answer, 5);

  assert.equal(parsed.data.questions[2].questionType, 'true_false');
  assert.deepEqual(parsed.data.questions[2].options, ['সত্য (True)', 'মিথ্যা (False)']);
  assert.equal(parsed.data.questions[2].answer, 0);

  assert.equal(parsed.data.questions[3].questionType, 'true_false_multi');
  assert.deepEqual(parsed.data.questions[3].tfAnswers, [true, false, true, true, false]);

  const exam: ExamDocument = {
    id: 'mixed-test',
    subject: parsed.data.subject,
    examTitle: parsed.data.examTitle,
    isActive: true,
    sourceType: 'json',
    negativeMarking: 0.25,
    questionCount: parsed.data.questions.length,
    questions: parsed.data.questions,
    createdBy: 'teacher',
  };

  let state = createInitialLiveExamState(exam.questions.length);
  state = lockAnswerOption(state, 0, 4); // correct SBA option E
  state = lockAnswerOption(state, 1, 5); // correct 6th option F
  state = lockAnswerOption(state, 2, 1); // wrong binary True/False (chose False)

  // Lock all 5 stems of Q3 matching [true, false, true, true, false]
  state = lockTrueFalseStem(state, 3, 0, true, 5);
  state = lockTrueFalseStem(state, 3, 1, false, 5);
  state = lockTrueFalseStem(state, 3, 2, true, 5);
  state = lockTrueFalseStem(state, 3, 3, true, 5);
  assert.equal(state.attempts[3].selectedOption, null); // not locked until 5th stem is chosen
  state = lockTrueFalseStem(state, 3, 4, false, 5);
  assert.equal(state.attempts[3].selectedOption, 0); // now locked!

  // Attempt to mutate stem 0 after lock -> ignored
  state = lockTrueFalseStem(state, 3, 0, false, 5);
  assert.equal(state.attempts[3].tfSelections?.[0], true);

  state = submitLiveExam(state, false);
  const report = buildExamReport(exam, { studentName: 'সাদিয়া', studentRoll: 'MED-12' }, state);
  assert.equal(report.correct, 3);
  assert.equal(report.wrong, 1);
  assert.equal(report.unanswered, 0);
  assert.equal(report.score, 2.75);
});



