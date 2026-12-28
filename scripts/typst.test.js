'use strict';

// File → Export → Typst: the book as Typst source (TYPST in app/print.js).
// What the writer typed must never turn into markup, and with typst and
// pdftotext installed a whole book is compiled and its words read back.

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = require('./app-files').appSource();
const cut = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const ctx = vm.createContext({ window: { Intl }, Intl });
vm.runInContext(cut('const OPENING_DASH =', '// A chapter\'s opening paragraph')
  + cut('const CAP_LEAD =', '// Where the paragraph\'s words begin')
  + cut('function markedRuns(', 'function spFountain(')
  + cut('const plainHeading =', 'function buildTxt(')
  + cut('function litrpgSpaces(', '// The box face')
  + cut('/* ---------- TYPST ---------- */', '// The Web Page and PDF read')
  + '\nthis.api = { typstText, typstRuns, typstParas, buildTypst };', ctx);
const { typstText, typstRuns, typstParas } = ctx.api;
const buildTypst = (data, fonts = {}) => ctx.api.buildTypst(data, fonts);

const p = (text, more = {}) => ({ text, runs: typeof text === 'string' ? [{ text }] : text, ...more });

const TRICKY = [
  '#hash $5 @home a_b *star* <tag> [x] ~ `tick` \\ back',
  'http://x.org // no comment /* nor this */ end',
  '3 -- 4 --- 5 and -7 degrees... well-known',
  '= no heading', '- no list', '+ no list', '/ no: term', '1. no list', '1999. A year.', '===',
  '"straight" isn\'t \'curly\'', '“curly” isn’t »straight«'
];
const book = {
  title: 'Wool *Omnibus* "#1"', subtitle: 'A [draft]', author: 'A. O\'Writer', language: 'en-GB', contents: true,
  sections: [
    { kind: 'copyright', heading: '', level: 0, front: true, paras: [p('© 2026 A. Writer')] },
    { kind: 'dedication', heading: '', level: 0, front: true, paras: [p('For @you')] },
    { kind: 'part', heading: 'Part I', partTitle: 'Down', level: 0, paras: [p('A quote.')] },
    { kind: 'chapter', heading: 'Chapter 1 — C# & [x]', level: 1, paras: [
      ...TRICKY.map((s) => p(s)),
      { sceneBreak: true, runs: [] },
      p([{ text: 'She said ' }, { text: 'no', i: true }, { text: '; then ' }, { text: 'yes', b: true }, { text: '.Then ' }, { text: 'left', u: true }, { text: '(once)' }, { fn: 'A #note.', text: '' }, { text: '; gone.' }]),
      { blank: true, runs: [] },
      p('First line', { poetry: true }), p('- second line', { poetry: true }),
      p('Name:   Bob', { litrpg: true }), p('', { litrpg: true }), p('  HP:  10', { litrpg: true }),
      p('Set flush.', { flush: true }), p('In the middle.', { align: 'center' }), p('Justified.', { align: 'justify' })
    ] },
    { kind: 'chapter', heading: '', level: 1, paras: [p('No heading here.')] },
    { kind: 'about', heading: 'About the Author', level: 0, paras: [p('Lives.')] }
  ]
};

test('what Typst would read as markup is escaped, and ordinary prose is left alone', () => {
  assert.equal(typstText('#a $b @c d_e *f* <g> [h] ~ `i` \\'), '\\#a \\$b \\@c d\\_e \\*f\\* \\<g> \\[h\\] \\~ \\`i\\` \\\\');
  assert.equal(typstText('a -- b -5 http://x /* y'), 'a \\-- b \\-5 http:\\//x \\/\\* y');
  assert.equal(typstText('= x'), '\\= x');
  assert.equal(typstText('12. x'), '12\\. x');
  const prose = 'A well-known man, “quoted”; he didn’t go. And/or (perhaps) 3.5 = 3.5?';
  assert.equal(typstText(prose), prose);
});

test('emphasis nests, and the character after a call never joins it', () => {
  assert.equal(typstRuns([{ text: 'a ' }, { text: 'b ', b: true }, { text: 'c', b: true, i: true }, { text: ' d' }]), 'a #strong[b #emph[c]] d');
  assert.equal(typstRuns([{ text: 'no', i: true }, { text: '; (x)' }]), '#emph[no];; (x)');
  assert.equal(typstRuns([{ text: 'no', i: true }, { text: '(x)' }]), '#emph[no];(x)');
  assert.equal(typstRuns([{ text: 'no', i: true }, { text: '.Then' }]), '#emph[no];.Then');
  assert.equal(typstRuns([{ text: 'no', i: true }, { text: '. Then' }]), '#emph[no]. Then');
  assert.equal(typstRuns([{ text: 'a', i: true }, { br: true, text: '\n', i: true }, { text: '- b', i: true }]), '#emph[a \\\n\\- b]');
  assert.equal(typstRuns([{ text: 'x' }, { fn: 'see [1]', text: '' }, { text: '(y)' }]), 'x#footnote[see \\[1\\]];(y)');
});

test('verses and boxes are one block each; alignment goes around them', () => {
  assert.equal(typstParas([p('a', { poetry: true }), p('b', { poetry: true }), p('c')]), '#poetry[\na \\\nb\n]\n\nc');
  assert.equal(typstParas([p('a  b', { litrpg: true })]), '#system-box[\na \u00a0b\n]');
  assert.equal(typstParas([p('a', { align: 'right' }), p('b', { align: 'justify' })]), '#align(right)[a]\n\nb');
});

test('the drop cap takes the first letter of the first prose line, with its opening quote', () => {
  const first = (runs, more) => typstParas([{ sceneBreak: true, runs: [] }, p(runs, more)], true).split('\n\n')[1];
  const plain = (s) => first([{ text: s }], { text: s });
  assert.equal(plain('The rain.'), '#opening[T][he rain.]');
  assert.equal(plain('“Who?” he said.'), '#opening[“W][ho?” he said.]');
  assert.equal(plain('A man.'), '#opening[A][#h(0.25em)man.]');
  assert.equal(plain('É- là.'), '#opening[É][\\- là.]');
  assert.equal(first([{ text: 'Then', i: true }, { text: '; now' }], { text: 'Then; now' }), '#opening[#emph[T]][#emph[hen];; now]');
  assert.equal(first([{ text: 'I', i: true }, { text: ' ran' }], { text: 'I ran' }), '#opening[#emph[I]][#h(0.25em)ran]');
  // none for a dash of speech, a letter alone, a footnote first or a centered line
  assert.equal(plain('— Hello.'), '— Hello.');
  assert.equal(plain('A'), 'A');
  assert.equal(first([{ fn: 'n', text: '' }, { text: 'The' }], { text: 'The' }), '#footnote[n]The');
  assert.equal(first([{ text: 'The' }], { text: 'The', align: 'center' }), '#align(center)[The]');
  // the first prose line only, past a verse
  assert.equal(typstParas([p('v', { poetry: true }), p('One.'), p('Two.')], true), '#poetry[\nv\n]\n\n#opening[O][ne.]\n\nTwo.');
});

test('the fonts are the writer\'s, and droplet comes only with a drop cap', () => {
  assert.doesNotMatch(buildTypst(book), /droplet|#opening|set text\(font: [^"]*"Georgia/);
  const src = buildTypst(book, { body: '("Georgia", "Times New Roman")', cap: '"Didot"' });
  assert.match(src, /#set text\(font: \("Georgia", "Times New Roman"\)\)/);
  assert.match(src, /dropcap\(height: 2, gap: 3pt, font: "Didot"/);
  assert.match(src, /#opening\[N\]\[o heading here\.\]/);
  assert.match(src, /\nLives\./, 'none on the pages at the back');
});

test('contents and page 1 come after the front pages', () => {
  const src = buildTypst(book);
  const at = ['#align(bottom)', 'For \\@you', '#outline()', '#counter(page).update(1)', '= Part I: Down', '== Chapter 1'].map((s) => src.indexOf(s));
  assert.ok(at.every((n, i) => n > 0 && (!i || n > at[i - 1])), String(at));
  assert.match(src, /lang: "en", region: "GB"/);
});

const has = (cmd, arg) => !spawnSync(cmd, [arg]).error;
test('typst compiles it, and every word reads back as typed', { skip: !(has('typst', '--version') && has('pdftotext', '-v')) }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-typst-'));
  try {
    const src = path.join(dir, 'book.typ');
    const pdf = path.join(dir, 'book.pdf');
    fs.writeFileSync(src, buildTypst(book));
    const run = spawnSync('typst', ['compile', src, pdf], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stderr, '', 'no warnings');
    // (without the spaces: lines wrap where the page does)
    const bare = (s) => s.replace(/[\s\u00a0\u00ad\u2060]+/g, '');
    const words = bare(spawnSync('pdftotext', ['-raw', pdf, '-'], { encoding: 'utf8' }).stdout);
    for (const s of [book.title, book.subtitle, book.author, ...TRICKY, 'Chapter 1 — C# & [x]', 'She said no; then yes.Then left(once)1; gone.',
      'A #note.', 'First line- second line', 'Name:   BobHP:  10', 'Set flush.', 'No heading here.']) {
      assert.ok(words.includes(bare(s)), s);
    }
    if (process.env.OUT) { fs.copyFileSync(src, path.join(process.env.OUT, 'book.typ')); fs.copyFileSync(pdf, path.join(process.env.OUT, 'book.pdf')); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
