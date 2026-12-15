import {
  ExamDocument,
  ExamReport,
  LiveExamState,
  MCQQuestion,
  NegativeMarkPenalty,
  QuestionAttemptState,
  QuestionType,
  StudentInfo,
  SubjectCode,
  SubmissionWebhookPayload,
  TopicReportItem,
  DifficultyReportItem,
} from '../types/exam';

export function normalizeNegativeMarking(raw: unknown): NegativeMarkPenalty {
  const num = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  if (num === 0.25) return 0.25;
  if (num === 0.5) return 0.5;
  return 0;
}

export function formatNegativeMarkingLabelBn(penalty: unknown): string {
  const normalized = normalizeNegativeMarking(penalty);
  if (normalized === 0.25) return 'প্রতি ভুলে -০.২৫ নেগেটিভ মার্কিং';
  if (normalized === 0.5) return 'প্রতি ভুলে -০.৫০ নেগেটিভ মার্কিং';
  return 'নেগেটিভ মার্কিং নেই';
}

export function formatNegativeMarkingShortBn(penalty: unknown): string {
  const normalized = normalizeNegativeMarking(penalty);
  if (normalized === 0.25) return 'নেগেটিভ: -০.২৫';
  if (normalized === 0.5) return 'নেগেটিভ: -০.৫০';
  return 'নেগেটিভ নেই';
}

export const QUESTION_BASE_SECONDS = 30;
export const RESULTS_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbzAiijBN_vtwnF-CG9diEiFCYBld9Fb_prmeU0xkXZKndO8swQXaiDsP-g26RhZaEN9fw/exec';

export function getOverallExamSeconds(questionCount: number): number {
  const safeCount = Number.isFinite(questionCount) ? Math.max(1, Math.floor(questionCount)) : 1;
  return safeCount * QUESTION_BASE_SECONDS;
}

export function formatDurationLabelBn(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) {
    return `${toBanglaDigits(secs)} সেকেন্ড`;
  }
  if (secs === 0) {
    return `${toBanglaDigits(mins)} মিনিট`;
  }
  return `${toBanglaDigits(mins)} মি. ${toBanglaDigits(secs)} সে.`;
}

export const BANGLA_OPTION_LABELS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'] as const;
export const ENGLISH_OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export function getOptionLabel(
  optIdx: number,
  question?: Pick<MCQQuestion, 'questionType' | 'options'>
): string {
  if (question?.questionType === 'true_false' && question.options.length === 2) {
    const raw = (question.options[optIdx] || '').trim().toLowerCase();
    if (/^(সত্য|true|t\b)/i.test(raw)) return 'T';
    if (/^(মিথ্যা|false|f\b)/i.test(raw)) return 'F';
  }
  return BANGLA_OPTION_LABELS[optIdx] ?? ENGLISH_OPTION_LABELS[optIdx] ?? String(optIdx + 1);
}

export function getQuestionTypeBadgeLabel(questionType?: QuestionType): string | null {
  if (questionType === 'sba') return 'SBA';
  if (questionType === 'true_false') return 'True / False';
  if (questionType === 'true_false_multi') return 'True / False (মাল্টি-স্টেম)';
  return null;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createInitialLiveExamState(questionCount: number): LiveExamState {
  const attempts: QuestionAttemptState[] = Array.from({ length: questionCount }, () => ({
    selectedOption: null,
    remainingSec: QUESTION_BASE_SECONDS,
    timeSpentSec: 0,
    expired: false,
    bankSavedSec: 0,
    bankUsedSec: 0,
  }));

  return {
    currentIndex: 0,
    overallRemainingSec: getOverallExamSeconds(questionCount),
    bonusBankSec: 0,
    totalBankEarnedSec: 0,
    totalBankUsedSec: 0,
    attempts,
    submitted: false,
    autoSubmitted: false,
  };
}

/**
 * One-time option lock: once an option is selected for a question (or if the question has expired),
 * it cannot be changed. Unused seconds from the 30s per-question budget carry over into the Bonus Time Bank.
 */
export function lockAnswerOption(
  state: LiveExamState,
  questionIndex: number,
  optionIndex: number
): LiveExamState {
  if (state.submitted) return state;
  if (questionIndex < 0 || questionIndex >= state.attempts.length) return state;
  if (optionIndex < 0 || optionIndex > 5) return state;

  const current = state.attempts[questionIndex];
  if (current.selectedOption !== null || current.expired) {
    return state;
  }

  const savedSec = Math.max(0, current.remainingSec);
  const nextAttempts = state.attempts.map((item, idx) =>
    idx === questionIndex
      ? {
          ...item,
          selectedOption: optionIndex,
          remainingSec: 0,
          bankSavedSec: savedSec,
        }
      : item
  );

  return {
    ...state,
    bonusBankSec: state.bonusBankSec + savedSec,
    totalBankEarnedSec: state.totalBankEarnedSec + savedSec,
    attempts: nextAttempts,
  };
}

/**
 * One-time per-stem T/F lock for multi-stem True/False questions.
 * Once every stem (2 to 6) has a T/F lock, the whole question locks and unused seconds move into Bonus Bank.
 */
export function lockTrueFalseStem(
  state: LiveExamState,
  questionIndex: number,
  stemIndex: number,
  value: boolean,
  totalStems: number
): LiveExamState {
  if (state.submitted) return state;
  if (questionIndex < 0 || questionIndex >= state.attempts.length) return state;
  if (totalStems < 2 || totalStems > 6 || stemIndex < 0 || stemIndex >= totalStems) return state;

  const current = state.attempts[questionIndex];
  if (current.selectedOption !== null || current.expired) {
    return state;
  }

  const prevSelections = Array.from({ length: totalStems }, (_, i) => current.tfSelections?.[i] ?? null);
  if (prevSelections[stemIndex] !== null) {
    return state;
  }

  const nextSelections = prevSelections.map((v, i) => (i === stemIndex ? value : v));
  const allLocked = nextSelections.every((v) => v !== null);
  const savedSec = allLocked ? Math.max(0, current.remainingSec) : 0;

  const nextAttempts = state.attempts.map((item, idx) =>
    idx === questionIndex
      ? {
          ...item,
          tfSelections: nextSelections,
          selectedOption: allLocked ? 0 : null,
          remainingSec: allLocked ? 0 : item.remainingSec,
          bankSavedSec: allLocked ? savedSec : item.bankSavedSec,
        }
      : item
  );

  return {
    ...state,
    bonusBankSec: state.bonusBankSec + savedSec,
    totalBankEarnedSec: state.totalBankEarnedSec + savedSec,
    attempts: nextAttempts,
  };
}

export function isQuestionAnswered(
  question: MCQQuestion,
  attempt?: QuestionAttemptState
): boolean {
  if (!attempt) return false;
  if (question.questionType === 'true_false_multi') {
    return (
      attempt.selectedOption !== null ||
      Boolean(attempt.tfSelections?.some((v) => v !== null && v !== undefined))
    );
  }
  return attempt.selectedOption !== null && attempt.selectedOption !== undefined;
}

export function isQuestionCorrect(
  question: MCQQuestion,
  attempt?: QuestionAttemptState
): boolean {
  if (!attempt) return false;
  if (question.questionType === 'true_false_multi' && Array.isArray(question.tfAnswers)) {
    if (question.tfAnswers.length !== question.options.length) return false;
    return question.tfAnswers.every((ans, i) => attempt.tfSelections?.[i] === ans);
  }
  return attempt.selectedOption === question.answer;
}

/**
 * Finds the next unanswered, non-expired question index after `fromIndex` (wrapping around),
 * or returns null if all questions are answered or expired.
 */
export function findNextOpenQuestionIndex(
  attempts: QuestionAttemptState[],
  fromIndex: number
): number | null {
  const len = attempts.length;
  for (let offset = 1; offset <= len; offset++) {
    const candidate = (fromIndex + offset) % len;
    const item = attempts[candidate];
    if (item.selectedOption === null && !item.expired) {
      return candidate;
    }
  }
  return null;
}

/**
 * Advances live exam timers by 1 second:
 * - Decrements overallRemainingSec (auto-submits at 0).
 * - If current question is unanswered & not expired:
 *   - Uses question's own remainingSec first.
 *   - When remainingSec hits 0, automatically draws from bonusBankSec if available.
 *   - When both remainingSec and bonusBankSec are 0, marks question expired and advances to next open question.
 */
export function tickLiveExam(state: LiveExamState): LiveExamState {
  if (state.submitted) return state;

  const nextOverall = Math.max(0, state.overallRemainingSec - 1);
  if (nextOverall === 0) {
    return {
      ...state,
      overallRemainingSec: 0,
      submitted: true,
      autoSubmitted: true,
    };
  }

  const idx = state.currentIndex;
  const current = state.attempts[idx];
  if (!current || current.selectedOption !== null || current.expired) {
    return {
      ...state,
      overallRemainingSec: nextOverall,
    };
  }

  let nextBonusBank = state.bonusBankSec;
  let nextTotalBankUsed = state.totalBankUsedSec;
  let nextQuestionRem = current.remainingSec;
  let nextQuestionExpired = false;
  let nextQuestionBankUsed = current.bankUsedSec;

  if (current.remainingSec > 0) {
    nextQuestionRem = current.remainingSec - 1;
    // If question's own 30s hit 0 AND there is no bonus bank left, mark expired
    if (nextQuestionRem === 0 && nextBonusBank === 0) {
      nextQuestionExpired = true;
    }
  } else if (nextBonusBank > 0) {
    nextBonusBank -= 1;
    nextTotalBankUsed += 1;
    nextQuestionBankUsed += 1;
    if (nextBonusBank === 0) {
      nextQuestionExpired = true;
    }
  } else {
    nextQuestionExpired = true;
  }

  const nextAttempts = state.attempts.map((item, i) =>
    i === idx
      ? {
          ...item,
          remainingSec: nextQuestionRem,
          timeSpentSec: item.timeSpentSec + 1,
          expired: nextQuestionExpired,
          bankUsedSec: nextQuestionBankUsed,
        }
      : item
  );

  let nextIndex = idx;
  if (nextQuestionExpired) {
    const openIdx = findNextOpenQuestionIndex(nextAttempts, idx);
    if (openIdx !== null) {
      nextIndex = openIdx;
    }
  }

  return {
    ...state,
    currentIndex: nextIndex,
    overallRemainingSec: nextOverall,
    bonusBankSec: nextBonusBank,
    totalBankUsedSec: nextTotalBankUsed,
    attempts: nextAttempts,
  };
}

export function submitLiveExam(state: LiveExamState, auto = false): LiveExamState {
  if (state.submitted) return state;
  return {
    ...state,
    submitted: true,
    autoSubmitted: auto,
  };
}

function getBanglaAssessment(percentage: number): {
  gradeLabel: string;
  assessmentTitle: string;
  assessmentMessage: string;
} {
  if (percentage >= 85) {
    return {
      gradeLabel: 'A+ (অসাধারণ)',
      assessmentTitle: 'বোর্ড ও ভর্তি পরীক্ষার জন্য চমৎকার প্রস্তুতি',
      assessmentMessage:
        'আপনার ধারণা অত্যন্ত স্পষ্ট এবং সময় ব্যবস্থাপনাও প্রশংসনীয়। কঠিন ও ভর্তি-মানের প্রশ্নগুলোতেও আপনার দখল শক্তিশালী।',
    };
  }
  if (percentage >= 70) {
    return {
      gradeLabel: 'A (খুব ভালো)',
      assessmentTitle: 'দৃঢ় প্রস্তুতি, সামান্য অনুশীলনেই পূর্ণ দক্ষতা',
      assessmentMessage:
        'মূল অধ্যায়গুলোর ওপর আপনার ভালো দখল রয়েছে। ভুল হওয়া নির্দিষ্ট টপিকগুলো রিভিশন করলে নম্বর ৮৫%-এর ওপরে নেওয়া সহজ হবে।',
    };
  }
  if (percentage >= 60) {
    return {
      gradeLabel: 'A- (ভালো)',
      assessmentTitle: 'ভিত্তি ভালো, মধ্যম ও কঠিন প্রশ্নে জোর দিন',
      assessmentMessage:
        'পাঠ্যবইয়ের মৌলিক অংশগুলো ভালোভাবে আয়ত্ত করেছেন। গাণিতিক ও প্রয়োগমূলক প্রশ্ন আরও অনুশীলন করুন।',
    };
  }
  if (percentage >= 50) {
    return {
      gradeLabel: 'B (সন্তোষজনক)',
      assessmentTitle: 'মাঝারি প্রস্তুতি, নিয়মিত রিভিশন প্রয়োজন',
      assessmentMessage:
        'বেশ কিছু গুরুত্বপূর্ণ টপিকে ঘাটতি রয়েছে। নিচের টপিকভিত্তিক অগ্রগতি দেখে দুর্বল অধ্যায়গুলো আবার পড়ুন।',
    };
  }
  if (percentage >= 33) {
    return {
      gradeLabel: 'C (উন্নতি প্রয়োজন)',
      assessmentTitle: 'মূল পাঠ্যবই পুনরায় মনোযোগ দিয়ে পড়া জরুরি',
      assessmentMessage:
        'প্রশ্নের ধরন বুঝতে এবং সূত্র প্রয়োগে আরও অনুশীলন দরকার। প্রতিটি প্রশ্নের ব্যাখ্যা ভালোভাবে পড়ে আবার পরীক্ষা দিন।',
    };
  }
  return {
    gradeLabel: 'F (পুনরায় অনুশীলন জরুরি)',
    assessmentTitle: 'অধ্যায়টি শুরু থেকে গুছিয়ে পড়ুন',
    assessmentMessage:
      'হতাশ হবেন না! মূল পাঠ্যবইয়ের উদাহরণ ও অনুশীলনী ভালোভাবে সম্পন্ন করে নিচের ব্যাখ্যাগুলো দেখে আবার চেষ্টা করুন।',
  };
}

export function buildExamReport(
  exam: ExamDocument,
  student: StudentInfo,
  liveState: LiveExamState
): ExamReport {
  const totalQuestions = exam.questions.length;
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  let answeredTimeSum = 0;
  let answeredCount = 0;

  const topicMap = new Map<string, { total: number; correct: number; wrong: number; unanswered: number }>();
  const diffOrder = ['সহজ', 'মধ্যম', 'কঠিন'];
  const diffMap = new Map<string, { total: number; correct: number; wrong: number; unanswered: number }>();

  exam.questions.forEach((q, idx) => {
    const attempt = liveState.attempts[idx] ?? {
      selectedOption: null,
      remainingSec: 0,
      timeSpentSec: 0,
      expired: false,
      bankSavedSec: 0,
      bankUsedSec: 0,
    };

    const topicName = q.topic?.trim() || 'সাধারণ টপিক';
    if (!topicMap.has(topicName)) {
      topicMap.set(topicName, { total: 0, correct: 0, wrong: 0, unanswered: 0 });
    }
    const tBucket = topicMap.get(topicName)!;
    tBucket.total += 1;

    const diffName = q.difficulty?.trim() || 'মধ্যম';
    if (!diffMap.has(diffName)) {
      diffMap.set(diffName, { total: 0, correct: 0, wrong: 0, unanswered: 0 });
    }
    const dBucket = diffMap.get(diffName)!;
    dBucket.total += 1;

    if (!isQuestionAnswered(q, attempt)) {
      unanswered += 1;
      tBucket.unanswered += 1;
      dBucket.unanswered += 1;
    } else {
      answeredCount += 1;
      answeredTimeSum += attempt.timeSpentSec;
      if (isQuestionCorrect(q, attempt)) {
        correct += 1;
        tBucket.correct += 1;
        dBucket.correct += 1;
      } else {
        wrong += 1;
        tBucket.wrong += 1;
        dBucket.wrong += 1;
      }
    }
  });

  const negativeMarking = normalizeNegativeMarking(exam.negativeMarking);
  const negativeDeduction = Math.round(wrong * negativeMarking * 100) / 100;
  const score = Math.round((correct - negativeDeduction) * 100) / 100;
  const percentage =
    totalQuestions > 0 ? Math.round((score / totalQuestions) * 1000) / 10 : 0;

  const topicStats: TopicReportItem[] = Array.from(topicMap.entries())
    .map(([topic, s]) => ({
      topic,
      total: s.total,
      correct: s.correct,
      wrong: s.wrong,
      unanswered: s.unanswered,
      percentage: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    }))
    .sort((a, b) => a.percentage - b.percentage);

  const difficultyStats: DifficultyReportItem[] = Array.from(diffMap.entries())
    .sort((a, b) => {
      const ia = diffOrder.indexOf(a[0]);
      const ib = diffOrder.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })
    .map(([difficulty, s]) => ({
      difficulty,
      total: s.total,
      correct: s.correct,
      wrong: s.wrong,
      unanswered: s.unanswered,
      percentage: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    }));

  const { gradeLabel, assessmentTitle, assessmentMessage } = getBanglaAssessment(percentage);

  const totalTimeUsedSec = Math.max(
    0,
    getOverallExamSeconds(totalQuestions) - liveState.overallRemainingSec
  );
  const avgTimePerAnsweredSec =
    answeredCount > 0 ? Math.round(answeredTimeSum / answeredCount) : 0;

  // Build actionable Bangla revision tips
  const revisionTips: string[] = [];
  if (negativeMarking > 0 && wrong > 0) {
    revisionTips.push(
      `নেগেটিভ মার্কিং সতর্কতা: ${toBanglaDigits(wrong)}টি ভুল উত্তরের জন্য ${toBanglaDigits(negativeDeduction)} নম্বর কাটা গেছে (প্রতি ভুলে -${toBanglaDigits(negativeMarking)})। নিশ্চিত না হয়ে অনুমান করে উত্তর দেবেন না।`
    );
  }

  const weakTopics = topicStats.filter((t) => t.percentage < 60).slice(0, 3);
  if (weakTopics.length > 0) {
    revisionTips.push(
      `দুর্বল টপিক চিহ্নিতকরণ: ${weakTopics
        .map((t) => `“${t.topic}” (${toBanglaDigits(t.percentage)}%)`)
        .join(', ')} — এই অংশগুলো পাঠ্যবই থেকে পুনরায় রিভিশন দিন।`
    );
  } else {
    revisionTips.push(
      'সব টপিকেই আপনার ৬০% বা তার বেশি নির্ভুলতা রয়েছে। এখন কঠিন মানের ভর্তি-পরীক্ষার প্রশ্ন অনুশীলনে জোর দিন।'
    );
  }

  if (unanswered >= 4) {
    revisionTips.push(
      `সময় ব্যবস্থাপনা: আপনার ${toBanglaDigits(unanswered)}টি প্রশ্ন অনুত্তরিত ছিল। সহজ প্রশ্নগুলো দ্রুত (১৫–২০ সেকেন্ডে) লক করে বোনাস টাইম ব্যাংক জমিয়ে রাখুন।`
    );
  } else {
    revisionTips.push(
      `বোনাস টাইম ব্যাংক ব্যবহার: দ্রুত উত্তর দিয়ে আপনি মোট ${toBanglaDigits(liveState.totalBankEarnedSec)} সেকেন্ড বোনাস সময় সঞ্চয় করেছেন।`
    );
  }

  const hardStat = difficultyStats.find((d) => d.difficulty === 'কঠিন');
  if (hardStat && hardStat.percentage < 60) {
    revisionTips.push(
      `কঠিন প্রশ্ন কৌশল: কঠিন স্তরের প্রশ্নগুলোতে নির্ভুলতা ${toBanglaDigits(hardStat.percentage)}%। প্রতিটি ভুল প্রশ্নের নিচের ব্যাখ্যা নোট খাতায় লিখে রাখুন।`
    );
  } else if (wrong > 0) {
    revisionTips.push(
      `ভুল সংশোধন: আপনার ভুল হওয়া ${toBanglaDigits(wrong)}টি প্রশ্নের সঠিক ব্যাখ্যা মনোযোগ দিয়ে দেখে নিন যাতে বোর্ড পরীক্ষায় একই ভুল আর না হয়।`
    );
  }

  const webhookPayload: SubmissionWebhookPayload = {
    subject: exam.examTitle,
    studentName: student.studentName.trim(),
    studentRoll: student.studentRoll.trim(),
    score,
    percentage,
    correct,
    wrong,
    unanswered,
  };

  return {
    exam,
    student,
    score,
    totalQuestions,
    percentage,
    correct,
    wrong,
    unanswered,
    negativeMarking,
    negativeDeduction,
    gradeLabel,
    assessmentTitle,
    assessmentMessage,
    totalTimeUsedSec,
    avgTimePerAnsweredSec,
    totalBankEarnedSec: liveState.totalBankEarnedSec,
    totalBankUsedSec: liveState.totalBankUsedSec,
    autoSubmitted: liveState.autoSubmitted,
    topicStats,
    difficultyStats,
    revisionTips,
    attempts: liveState.attempts,
    webhookPayload,
    submittedAtIso: new Date().toISOString(),
  };
}

const SUBJECT_ALIAS_MAP: Record<string, SubjectCode> = {
  physics: 'Physics',
  'পদার্থবিজ্ঞান': 'Physics',
  chemistry: 'Chemistry',
  'রসায়ন': 'Chemistry',
  'রসায়ন': 'Chemistry',
  zoology: 'Zoology',
  'প্রাণিবিজ্ঞান': 'Zoology',
  botany: 'Botany',
  'উদ্ভিদবিজ্ঞান': 'Botany',
  math: 'Math',
  'higher math': 'Math',
  'উচ্চতর গণিত': 'Math',
  ict: 'ICT',
  'তথ্য ও যোগাযোগ প্রযুক্তি': 'ICT',
};

export function normalizeSubjectCode(raw: string): SubjectCode | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const key = trimmed.toLowerCase();
  return SUBJECT_ALIAS_MAP[key] ?? SUBJECT_ALIAS_MAP[trimmed] ?? trimmed.slice(0, 80);
}

export interface ParsedExamPayload {
  subject: SubjectCode;
  examTitle: string;
  paper?: string;
  chapter?: string;
  negativeMarking?: NegativeMarkPenalty;
  questions: MCQQuestion[];
}

function normalizeQuestionType(rawType: unknown): QuestionType | undefined {
  if (typeof rawType !== 'string') return undefined;
  const norm = rawType.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!norm) return undefined;
  if (norm === 'sba' || norm === 'single_best_answer' || norm === 'single_best') {
    return 'sba';
  }
  if (
    norm === 'true_false_multi' ||
    norm === 'multi_tf' ||
    norm === 'tf_multi' ||
    norm === 'multiple_true_false' ||
    norm === 'true/false_multi' ||
    norm === 'true_false_stems'
  ) {
    return 'true_false_multi';
  }
  if (
    norm === 'tf' ||
    norm === 't/f' ||
    norm === 'true_false' ||
    norm === 'true/false' ||
    norm === 'truefalse' ||
    norm === 'সত্য/মিথ্যা' ||
    norm === 'সত্য_মিথ্যা'
  ) {
    return 'true_false';
  }
  if (norm === 'mcq' || norm === 'multiple_choice') {
    return 'mcq';
  }
  return undefined;
}

function parseBooleanToken(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
    return null;
  }
  if (typeof val === 'string') {
    const t = val.trim().toLowerCase();
    if (/^(t|true|yes|সত্য|স|ঠিক|1)$/.test(t)) return true;
    if (/^(f|false|no|মিথ্যা|মি|ভুল|0)$/.test(t)) return false;
  }
  return null;
}

function extractContiguousKeys(
  rec: Record<string, unknown>,
  keys: string[]
): string[] | null {
  let count = 0;
  for (let i = 0; i < keys.length; i++) {
    if (rec[keys[i]] !== undefined) {
      count++;
    } else {
      break;
    }
  }
  if (count >= 2 && count <= 6) {
    return keys.slice(0, count).map((k) => String(rec[k] ?? '').trim());
  }
  return null;
}

function normalizeOptionsAndInlineTf(q: Record<string, unknown>): {
  options: string[] | null;
  inlineTfAnswers?: boolean[];
} {
  const rawOpts = q.options ?? q.choices ?? q.opts ?? q.stems ?? q.statements;
  if (Array.isArray(rawOpts)) {
    const texts: string[] = [];
    const inlineTf: Array<boolean | null> = [];
    for (const item of rawOpts) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const rec = item as Record<string, unknown>;
        const text = String(
          rec.text ?? rec.label ?? rec.statement ?? rec.option ?? rec.title ?? ''
        ).trim();
        texts.push(text);
        const tfTok = parseBooleanToken(
          rec.answer ?? rec.tf ?? rec.isTrue ?? rec.correct ?? rec.ans
        );
        inlineTf.push(tfTok);
      } else {
        texts.push(String(item ?? '').trim());
        inlineTf.push(null);
      }
    }
    const allHaveTf =
      texts.length >= 2 && inlineTf.every((v) => v !== null);
    return {
      options: texts,
      inlineTfAnswers: allHaveTf ? (inlineTf as boolean[]) : undefined,
    };
  }

  if (rawOpts && typeof rawOpts === 'object') {
    const rec = rawOpts as Record<string, unknown>;
    const keySets: string[][] = [
      ['A', 'B', 'C', 'D', 'E', 'F'],
      ['a', 'b', 'c', 'd', 'e', 'f'],
      ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'],
      ['0', '1', '2', '3', '4', '5'],
      ['1', '2', '3', '4', '5', '6'],
      ['T', 'F'],
    ];
    for (const keys of keySets) {
      const extracted = extractContiguousKeys(rec, keys);
      if (extracted) {
        return { options: extracted };
      }
    }
  }

  const propSets: string[][] = [
    ['optionA', 'optionB', 'optionC', 'optionD', 'optionE', 'optionF'],
    ['option1', 'option2', 'option3', 'option4', 'option5', 'option6'],
    ['a', 'b', 'c', 'd', 'e', 'f'],
    ['stem1', 'stem2', 'stem3', 'stem4', 'stem5', 'stem6'],
  ];
  for (const keys of propSets) {
    const extracted = extractContiguousKeys(q, keys);
    if (extracted) {
      return { options: extracted };
    }
  }
  return { options: null };
}

function normalizeMultiTfAnswers(
  rawTf: unknown,
  optsLength: number
): boolean[] | null {
  if (Array.isArray(rawTf) && rawTf.length === optsLength) {
    const parsed = rawTf.map((item) => parseBooleanToken(item));
    if (parsed.every((v) => v !== null)) {
      return parsed as boolean[];
    }
  }
  if (typeof rawTf === 'string') {
    const trimmed = rawTf.trim();
    if (!trimmed) return null;
    const compact = trimmed.replace(/[\s,|/;-]+/g, '');
    if (compact.length === optsLength && /^[tfTF]+$/.test(compact)) {
      return compact.split('').map((ch) => ch.toLowerCase() === 't');
    }
    const tokens = trimmed.split(/[\s,|/;]+/).filter(Boolean);
    if (tokens.length === optsLength) {
      const parsed = tokens.map((tok) => parseBooleanToken(tok));
      if (parsed.every((v) => v !== null)) {
        return parsed as boolean[];
      }
    }
  }
  if (rawTf && typeof rawTf === 'object' && !Array.isArray(rawTf)) {
    const rec = rawTf as Record<string, unknown>;
    const keySets: string[][] = [
      ['A', 'B', 'C', 'D', 'E', 'F'],
      ['a', 'b', 'c', 'd', 'e', 'f'],
      ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'],
      ['0', '1', '2', '3', '4', '5'],
      ['1', '2', '3', '4', '5', '6'],
    ];
    for (const keys of keySets) {
      const slice = keys.slice(0, optsLength);
      if (slice.every((k) => rec[k] !== undefined)) {
        const parsed = slice.map((k) => parseBooleanToken(rec[k]));
        if (parsed.every((v) => v !== null)) {
          return parsed as boolean[];
        }
      }
    }
  }
  return null;
}

function normalizeAnswerIndex(rawAnswer: unknown, opts: string[]): number | null {
  const maxIdx = opts.length - 1;
  if (typeof rawAnswer === 'boolean' && opts.length === 2) {
    const trueOptIdx = opts.findIndex((o) => /^(সত্য|true|t\b)/i.test(o.trim()));
    const falseOptIdx = opts.findIndex((o) => /^(মিথ্যা|false|f\b)/i.test(o.trim()));
    if (rawAnswer) return trueOptIdx !== -1 ? trueOptIdx : 0;
    return falseOptIdx !== -1 ? falseOptIdx : 1;
  }
  if (
    typeof rawAnswer === 'number' &&
    Number.isInteger(rawAnswer) &&
    rawAnswer >= 0 &&
    rawAnswer <= maxIdx
  ) {
    return rawAnswer;
  }
  if (typeof rawAnswer === 'string') {
    const trimmed = rawAnswer.trim();
    if (/^[0-5]$/.test(trimmed)) {
      const num = Number(trimmed);
      if (num >= 0 && num <= maxIdx) return num;
    }
    const lower = trimmed.toLowerCase();
    const letterIdx = ['a', 'b', 'c', 'd', 'e', 'f'].indexOf(lower);
    if (letterIdx !== -1 && letterIdx <= maxIdx) return letterIdx;
    const bnIdx = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'].indexOf(trimmed);
    if (bnIdx !== -1 && bnIdx <= maxIdx) return bnIdx;
    const textMatchIdx = opts.findIndex((o) => o === trimmed || o.toLowerCase() === lower);
    if (textMatchIdx !== -1) return textMatchIdx;
    if (opts.length === 2) {
      const boolTok = parseBooleanToken(trimmed);
      if (boolTok !== null) {
        const trueOptIdx = opts.findIndex((o) => /^(সত্য|true|t\b)/i.test(o.trim()));
        const falseOptIdx = opts.findIndex((o) => /^(মিথ্যা|false|f\b)/i.test(o.trim()));
        if (boolTok) return trueOptIdx !== -1 ? trueOptIdx : 0;
        return falseOptIdx !== -1 ? falseOptIdx : 1;
      }
    }
  }
  return null;
}

export function parseAndValidateExamJson(
  rawText: string
): { ok: true; data: ParsedExamPayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'সঠিক JSON ফরম্যাট নয়। কমা, কোটেশন ও ব্র্যাকেট যাচাই করুন।' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'JSON একটি অবজেক্ট হতে হবে যাতে subject, examTitle এবং questions থাকবে।' };
  }

  const obj = parsed as Record<string, unknown>;
  const rawSubject = obj.subject ?? obj.Subject ?? obj.subjectName ?? '';
  const subject = normalizeSubjectCode(String(rawSubject));
  if (!subject) {
    return {
      ok: false,
      error: 'অনুগ্রহ করে subject-এর নাম লিখুন (যেমন: Physics, English, General Knowledge বা বাংলা নাম)।',
    };
  }

  const rawTitle = obj.examTitle ?? obj.title ?? obj.examName ?? '';
  const examTitle = typeof rawTitle === 'string' ? rawTitle.trim().slice(0, 500) : '';
  if (examTitle.length < 2) {
    return { ok: false, error: 'examTitle অবশ্যই কমপক্ষে ২ অক্ষরের হতে হবে।' };
  }

  let parsedNegativeMarking: NegativeMarkPenalty | undefined;
  const rawNeg = obj.negativeMarking ?? obj.negativeMark;
  if (rawNeg !== undefined && rawNeg !== null && rawNeg !== '') {
    const numNeg = Number(rawNeg);
    if (numNeg !== 0 && numNeg !== 0.25 && numNeg !== 0.5) {
      return {
        ok: false,
        error: 'negativeMarking অবশ্যই 0, 0.25 অথবা 0.5 হতে হবে।',
      };
    }
    parsedNegativeMarking = numNeg;
  }

  if (!Array.isArray(obj.questions) || obj.questions.length === 0) {
    return { ok: false, error: 'questions অ্যারেতে কমপক্ষে ১টি প্রশ্ন থাকতে হবে।' };
  }

  const defaultExamQType = normalizeQuestionType(obj.questionType ?? obj.type);
  const validatedQuestions: MCQQuestion[] = [];

  for (let i = 0; i < obj.questions.length; i++) {
    const q = obj.questions[i] as Record<string, unknown>;
    if (!q || typeof q !== 'object') {
      return { ok: false, error: `প্রশ্ন #${toBanglaDigits(i + 1)} সঠিক অবজেক্ট নয়।` };
    }

    const rawQText = q.question ?? q.questionText ?? q.prompt ?? q.title;
    const questionText = typeof rawQText === 'string' ? rawQText.trim() : '';
    if (!questionText || questionText.length > 20000) {
      return {
        ok: false,
        error: `প্রশ্ন #${toBanglaDigits(i + 1)}-এর প্রশ্নবাক্য ফাঁকা বা অতিরিক্ত দীর্ঘ।`,
      };
    }

    const explicitType =
      normalizeQuestionType(q.questionType ?? q.type ?? q.format) ?? defaultExamQType;
    const rawAnswer = q.answer ?? q.correctAnswer ?? q.correctOption ?? q.correct ?? q.ans;
    let { options: opts, inlineTfAnswers } = normalizeOptionsAndInlineTf(q);

    // Synthesize binary True/False options automatically if teacher omitted options for a True/False question
    if ((!opts || opts.length === 0) && (explicitType === 'true_false' || typeof rawAnswer === 'boolean' || (typeof rawAnswer === 'string' && /^(t|f|true|false|সত্য|মিথ্যা)$/i.test(rawAnswer.trim())))) {
      opts = ['সত্য (True)', 'মিথ্যা (False)'];
    }

    if (!opts || opts.length < 2 || opts.length > 6) {
      return {
        ok: false,
        error: `প্রশ্ন #${toBanglaDigits(i + 1)}-এ ২ থেকে ৬টি অপশন থাকতে হবে (যেমন: True/False-এ ২টি বা MCQ/SBA-তে ৪, ৫ বা ৬টি)।`,
      };
    }

    if (opts.some((o) => !o || o.length > 5000)) {
      return {
        ok: false,
        error: `প্রশ্ন #${toBanglaDigits(i + 1)}-এর প্রতিটি অপশন ফাঁকা থাকা যাবে না (সর্বোচ্চ ৫০০০ অক্ষর)।`,
      };
    }

    const candidateTfRaw =
      q.tfAnswers ?? q.answers ?? inlineTfAnswers ?? rawAnswer;
    const hasExplicitMultiTf =
      explicitType === 'true_false_multi' ||
      (explicitType === 'true_false' && opts.length > 2) ||
      q.tfAnswers !== undefined ||
      q.answers !== undefined ||
      Boolean(inlineTfAnswers) ||
      Array.isArray(rawAnswer) ||
      (typeof rawAnswer === 'string' &&
        /^([tfTF][\s,|/;-]*){2,6}$/.test(rawAnswer.trim()) &&
        rawAnswer.trim().replace(/[\s,|/;-]+/g, '').length === opts.length);
    const multiTfAnswers = hasExplicitMultiTf
      ? normalizeMultiTfAnswers(candidateTfRaw, opts.length)
      : null;

    let resolvedType: QuestionType = explicitType ?? 'mcq';
    let answerIdx = 0;
    let tfAnswers: boolean[] | undefined;

    if (multiTfAnswers) {
      resolvedType = 'true_false_multi';
      tfAnswers = multiTfAnswers;
      answerIdx = 0;
    } else if (explicitType === 'true_false_multi' || (explicitType === 'true_false' && opts.length > 2)) {
      return {
        ok: false,
        error: `প্রশ্ন #${toBanglaDigits(i + 1)}-এর মাল্টি-স্টেম True/False উত্তরের সংখ্যা (${toBanglaDigits(opts.length)}টি) অপশনের সংখ্যার সমান হতে হবে (যেমন [true, false, ...] বা "TFTTF")।`,
      };
    } else {
      const parsedIdx = normalizeAnswerIndex(rawAnswer, opts);
      if (parsedIdx === null) {
        return {
          ok: false,
          error: `প্রশ্ন #${toBanglaDigits(i + 1)}-এর answer অবশ্যই অপশনের সংখ্যা অনুযায়ী (০–${toBanglaDigits(opts.length - 1)}, A–${ENGLISH_OPTION_LABELS[opts.length - 1]}, ক–${BANGLA_OPTION_LABELS[opts.length - 1]} বা true/false) হতে হবে।`,
        };
      }
      answerIdx = parsedIdx;
      if (
        opts.length === 2 &&
        (resolvedType === 'true_false' ||
          typeof rawAnswer === 'boolean' ||
          (typeof rawAnswer === 'string' && /^(t|f|true|false|সত্য|মিথ্যা)$/i.test(rawAnswer.trim())))
      ) {
        resolvedType = 'true_false';
      }
    }

    const topic =
      String(q.topic ?? q.chapter ?? q.category ?? 'সাধারণ টপিক')
        .trim()
        .slice(0, 500) || 'সাধারণ টপিক';
    const rawDiff = String(q.difficulty ?? q.level ?? 'মধ্যম')
      .trim()
      .slice(0, 80);
    const difficulty = rawDiff || 'মধ্যম';
    const source = String(q.source ?? q.reference ?? 'HSC বোর্ড সিলেবাস')
      .trim()
      .slice(0, 500);
    const explanation = String(q.explanation ?? q.exp ?? q.solution ?? '')
      .trim()
      .slice(0, 20000);

    const item: MCQQuestion = {
      id: i + 1,
      questionType: resolvedType,
      topic,
      difficulty,
      source,
      question: questionText,
      options: opts,
      answer: answerIdx,
      explanation,
    };
    if (tfAnswers) {
      item.tfAnswers = tfAnswers;
    }

    validatedQuestions.push(item);
  }

  return {
    ok: true,
    data: {
      subject,
      examTitle,
      paper: typeof obj.paper === 'string' ? obj.paper.trim().slice(0, 200) : undefined,
      chapter: typeof obj.chapter === 'string' ? obj.chapter.trim().slice(0, 300) : undefined,
      negativeMarking: parsedNegativeMarking,
      questions: validatedQuestions,
    },
  };
}

/**
 * Auto-POSTs student results to the teacher's Google Apps Script endpoint
 * using exact required mode: "no-cors" and Content-Type: "text/plain;charset=utf-8".
 */
export async function postResultToAppsScript(
  payload: SubmissionWebhookPayload
): Promise<{ sent: boolean; error?: string }> {
  try {
    await fetch(RESULTS_WEBHOOK_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'নেটওয়ার্ক ত্রুটির কারণে ফলাফল পাঠানো যায়নি।',
    };
  }
}
