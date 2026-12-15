export type CoreSubjectCode =
  | 'Physics'
  | 'Chemistry'
  | 'Zoology'
  | 'Botany'
  | 'Math'
  | 'ICT';

export type SubjectCode = string;

export type DifficultyLevel = 'সহজ' | 'মধ্যম' | 'কঠিন';

export type NegativeMarkPenalty = 0 | 0.25 | 0.5;

export const NEGATIVE_MARKING_OPTIONS: Array<{
  value: NegativeMarkPenalty;
  label: string;
  shortLabel: string;
}> = [
  { value: 0, label: 'নেগেটিভ মার্কিং নেই (০)', shortLabel: 'নেগেটিভ নেই' },
  { value: 0.25, label: 'প্রতি ভুলে -০.২৫', shortLabel: '-০.২৫ / ভুল' },
  { value: 0.5, label: 'প্রতি ভুলে -০.৫০', shortLabel: '-০.৫০ / ভুল' },
];

export interface SubjectInfo {
  code: SubjectCode;
  bnName: string;
  enName: string;
  papers: string[];
  shortCode: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
}

export const SUBJECTS: SubjectInfo[] = [
  {
    code: 'Physics',
    bnName: 'পদার্থবিজ্ঞান',
    enName: 'Physics',
    papers: ['১ম পত্র', '২য় পত্র'],
    shortCode: 'PHY',
    accentText: 'text-blue-700',
    accentBg: 'bg-blue-50',
    accentBorder: 'border-blue-200',
  },
  {
    code: 'Chemistry',
    bnName: 'রসায়ন',
    enName: 'Chemistry',
    papers: ['১ম পত্র', '২য় পত্র'],
    shortCode: 'CHE',
    accentText: 'text-teal-700',
    accentBg: 'bg-teal-50',
    accentBorder: 'border-teal-200',
  },
  {
    code: 'Zoology',
    bnName: 'প্রাণিবিজ্ঞান',
    enName: 'Zoology',
    papers: ['জীববিজ্ঞান ২য় পত্র'],
    shortCode: 'ZOO',
    accentText: 'text-rose-700',
    accentBg: 'bg-rose-50',
    accentBorder: 'border-rose-200',
  },
  {
    code: 'Botany',
    bnName: 'উদ্ভিদবিজ্ঞান',
    enName: 'Botany',
    papers: ['জীববিজ্ঞান ১ম পত্র'],
    shortCode: 'BOT',
    accentText: 'text-emerald-700',
    accentBg: 'bg-emerald-50',
    accentBorder: 'border-emerald-200',
  },
  {
    code: 'Math',
    bnName: 'উচ্চতর গণিত',
    enName: 'Math',
    papers: ['১ম পত্র', '২য় পত্র'],
    shortCode: 'MAT',
    accentText: 'text-indigo-700',
    accentBg: 'bg-indigo-50',
    accentBorder: 'border-indigo-200',
  },
  {
    code: 'ICT',
    bnName: 'তথ্য ও যোগাযোগ প্রযুক্তি',
    enName: 'ICT',
    papers: ['একক পত্র'],
    shortCode: 'ICT',
    accentText: 'text-amber-700',
    accentBg: 'bg-amber-50',
    accentBorder: 'border-amber-200',
  },
];

export const SUBJECT_MAP: Record<string, SubjectInfo | undefined> = SUBJECTS.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<string, SubjectInfo | undefined>
);

const CUSTOM_SUBJECT_STYLES = [
  { accentText: 'text-violet-700', accentBg: 'bg-violet-50', accentBorder: 'border-violet-200' },
  { accentText: 'text-cyan-700', accentBg: 'bg-cyan-50', accentBorder: 'border-cyan-200' },
  { accentText: 'text-sky-700', accentBg: 'bg-sky-50', accentBorder: 'border-sky-200' },
  { accentText: 'text-fuchsia-700', accentBg: 'bg-fuchsia-50', accentBorder: 'border-fuchsia-200' },
  { accentText: 'text-orange-700', accentBg: 'bg-orange-50', accentBorder: 'border-orange-200' },
];

export function getSubjectMeta(subject: string): SubjectInfo {
  const clean = (subject || '').trim();
  if (!clean) {
    return SUBJECTS[0];
  }
  const direct = SUBJECT_MAP[clean];
  if (direct) return direct;

  const lower = clean.toLowerCase();
  const matched = SUBJECTS.find(
    (s) =>
      s.code.toLowerCase() === lower ||
      s.enName.toLowerCase() === lower ||
      s.bnName === clean
  );
  if (matched) return matched;

  const asciiLetters = clean.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const shortCode = asciiLetters.slice(0, 3) || 'SUB';
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const palette = CUSTOM_SUBJECT_STYLES[hash % CUSTOM_SUBJECT_STYLES.length];

  return {
    code: clean,
    bnName: clean,
    enName: clean,
    papers: ['১ম পত্র', '২য় পত্র', 'একক পত্র'],
    shortCode,
    ...palette,
  };
}

export type QuestionType = 'mcq' | 'sba' | 'true_false' | 'true_false_multi';

export interface MCQQuestion {
  id: number;
  questionType?: QuestionType;
  topic: string;
  difficulty: DifficultyLevel | string;
  source: string;
  question: string;
  options: string[]; // 2 to 6 options (True/False = 2, Standard/SBA/Multi-TF = 4, 5, or 6)
  answer: number; // 0 .. options.length - 1 (for single-choice mcq/sba/true_false)
  tfAnswers?: boolean[]; // Per-stem True/False answers when questionType === 'true_false_multi'
  explanation: string;
}

export interface ExamDocument {
  id: string;
  subject: SubjectCode;
  examTitle: string;
  paper?: string;
  chapter?: string;
  isActive: boolean;
  sourceType: 'ai' | 'json' | 'seed';
  negativeMarking?: NegativeMarkPenalty;
  questionCount: number;
  questions: MCQQuestion[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isLocalOnly?: boolean;
}

export interface StudentInfo {
  studentName: string;
  studentRoll: string;
}

export interface QuestionAttemptState {
  selectedOption: number | null;
  tfSelections?: Array<boolean | null>;
  remainingSec: number;
  timeSpentSec: number;
  expired: boolean;
  bankSavedSec: number;
  bankUsedSec: number;
}

export interface LiveExamState {
  currentIndex: number;
  overallRemainingSec: number;
  bonusBankSec: number;
  totalBankEarnedSec: number;
  totalBankUsedSec: number;
  attempts: QuestionAttemptState[];
  submitted: boolean;
  autoSubmitted: boolean;
}

export interface TopicReportItem {
  topic: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  percentage: number;
}

export interface DifficultyReportItem {
  difficulty: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  percentage: number;
}

export interface SubmissionWebhookPayload {
  subject: string;
  studentName: string;
  studentRoll: string;
  score: number;
  percentage: number;
  correct: number;
  wrong: number;
  unanswered: number;
}

export interface ExamReport {
  exam: ExamDocument;
  student: StudentInfo;
  score: number;
  totalQuestions: number;
  percentage: number;
  correct: number;
  wrong: number;
  unanswered: number;
  negativeMarking: NegativeMarkPenalty;
  negativeDeduction: number;
  gradeLabel: string;
  assessmentTitle: string;
  assessmentMessage: string;
  totalTimeUsedSec: number;
  avgTimePerAnsweredSec: number;
  totalBankEarnedSec: number;
  totalBankUsedSec: number;
  autoSubmitted: boolean;
  topicStats: TopicReportItem[];
  difficultyStats: DifficultyReportItem[];
  revisionTips: string[];
  attempts: QuestionAttemptState[];
  webhookPayload: SubmissionWebhookPayload;
  submittedAtIso: string;
}

export interface KnowledgeBaseDocument {
  name: string;
  displayName: string;
  state: string;
  sizeBytes?: string;
  createTime?: string;
}

export interface KnowledgeBaseStatus {
  subject: SubjectCode;
  storeName: string | null;
  displayName: string;
  documents: KnowledgeBaseDocument[];
}
