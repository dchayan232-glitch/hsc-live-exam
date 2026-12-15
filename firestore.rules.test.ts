import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces rules_version 2 and global default-deny safety net', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules covers all 3 collections from firebase-blueprint.json', () => {
  assert.match(rulesContent, /match \/exams\/\{examId\}/);
  assert.match(rulesContent, /match \/knowledge_bases\/\{subjectId\}/);
  assert.match(rulesContent, /match \/admins\/\{uid\}/);
});

test('firestore.rules blocks unverified email spoofing and enforces verified teacher admin', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /request\.auth\.token\.email == 'dchayan232@gmail\.com'/);
});

test('firestore.rules enforces strict key allowlists, ID regex, immutable audit fields, and server timestamps', () => {
  assert.match(rulesContent, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesContent, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.createdBy == existing\(\)\.createdBy/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
});

test('firestore.rules enforces student read restriction to active exams and denies admin list PII scraping', () => {
  assert.match(rulesContent, /allow list: if existing\(\)\.isActive == true \|\| isBootstrappedAdmin\(\);/);
  assert.match(rulesContent, /match \/admins\/\{uid\}[\s\S]*allow list: if false;/);
});

test('firestore.rules supports custom subjects and 100/200+ question exams', () => {
  assert.match(rulesContent, /function isValidSubject\(subject\)\s*\{\s*return subject is string && subject\.size\(\) >= 1 && subject\.size\(\) <= 80;\s*\}/);
  assert.doesNotMatch(rulesContent, /data\.questions\.size\(\) <= 60/);
  assert.match(rulesContent, /data\.questions\.size\(\) <= 5000/);
  assert.match(rulesContent, /item\.id <= 10000/);
});

test('firestore.rules validates negativeMarking values (0, 0.25, 0.5) and permits admin updates', () => {
  assert.match(rulesContent, /'negativeMarking'/);
  assert.match(rulesContent, /data\.negativeMarking == 0\.25/);
  assert.match(rulesContent, /data\.negativeMarking == 0\.5/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(\['negativeMarking', 'updatedAt'\]\)/);
});

test('firestore.rules allows long formatted exam JSON strings without artificial truncation', () => {
  assert.match(rulesContent, /data\.examTitle\.size\(\) <= 500/);
  assert.match(rulesContent, /item\.question\.size\(\) <= 20000/);
  assert.match(rulesContent, /item\.explanation\.size\(\) <= 20000/);
  assert.match(rulesContent, /item\.options\[0\]\.size\(\) <= 5000/);
});

test('firestore.rules supports 4/5/6 options, SBA, and True/False question types', () => {
  assert.match(rulesContent, /item\.options\.size\(\) >= 2 && item\.options\.size\(\) <= 6/);
  assert.match(rulesContent, /item\.options\[4\]/);
  assert.match(rulesContent, /item\.options\[5\]/);
  assert.match(rulesContent, /item\.answer < item\.options\.size\(\)/);
  assert.match(rulesContent, /'sba'/);
  assert.match(rulesContent, /'true_false'/);
  assert.match(rulesContent, /'true_false_multi'/);
  assert.match(rulesContent, /'tfAnswers'/);
});

