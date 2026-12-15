import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFormattedText } from './formattedText';

test('parseFormattedText parses HTML underline, bold, italic, sup, sub, and br tags cleanly', () => {
  const nodes = parseFormattedText(
    'He is <u>very honest</u> and <b>kind</b>. Formula: H<sub>2</sub>O &amp; x<sup>2</sup>.<br/>Line 2'
  );
  const uNode = nodes.find((n) => n.type === 'element' && n.tag === 'u');
  assert.ok(uNode && uNode.type === 'element');
  assert.deepEqual(uNode.children, [{ type: 'text', value: 'very honest' }]);

  const bNode = nodes.find((n) => n.type === 'element' && n.tag === 'b');
  assert.ok(bNode && bNode.type === 'element');
  assert.deepEqual(bNode.children, [{ type: 'text', value: 'kind' }]);

  const subNode = nodes.find((n) => n.type === 'element' && n.tag === 'sub');
  assert.ok(subNode && subNode.type === 'element');
  assert.deepEqual(subNode.children, [{ type: 'text', value: '2' }]);

  const supNode = nodes.find((n) => n.type === 'element' && n.tag === 'sup');
  assert.ok(supNode && supNode.type === 'element');
  assert.deepEqual(supNode.children, [{ type: 'text', value: '2' }]);

  assert.equal(nodes.some((n) => n.type === 'br'), true);
  assert.equal(
    nodes.some((n) => n.type === 'text' && n.value.includes('&')),
    true
  );
});

test('parseFormattedText supports span style underline, ins tag, and Markdown __underline__ while preserving fill-in-the-blanks', () => {
  const spanNodes = parseFormattedText(
    'Identify <span style="text-decoration: underline;">this clause</span> and <ins>that phrase</ins>.'
  );
  const uNodes = spanNodes.filter((n) => n.type === 'element' && n.tag === 'u');
  assert.equal(uNodes.length, 2);

  const mdNodes = parseFormattedText('The word __ubiquitous__ means _____ everywhere.');
  const mdU = mdNodes.find((n) => n.type === 'element' && n.tag === 'u');
  assert.ok(mdU && mdU.type === 'element');
  assert.deepEqual(mdU.children, [{ type: 'text', value: 'ubiquitous' }]);
  assert.equal(
    mdNodes.some((n) => n.type === 'text' && n.value.includes('_____')),
    true
  );
});

test('parseFormattedText treats unsafe HTML tags and math comparisons as harmless literal text', () => {
  const xss = parseFormattedText('<script>alert(1)</script> If x < 5 and y > 2');
  // Must NOT produce an element for script
  assert.equal(xss.some((n) => n.type === 'element'), false);
  const combined = xss.map((n) => (n.type === 'text' ? n.value : '')).join('');
  assert.match(combined, /x < 5 and y > 2/);
});
