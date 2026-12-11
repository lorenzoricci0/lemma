import {extractDefinitions} from './tex-definitions.mjs';

// Importazione conservativa: il risultato usa lo stesso renderer della pubblicazione.
export function importTeX(source, filename = 'pagina.tex') {
  if (source.includes('\x00')) throw new Error('Il file contiene caratteri non validi.');
  source = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/(?<!\\)%[^\n]*/g, '');
  if (/\\(?:input|include|includegraphics|bibliography|addbibresource)\b/.test(source)) {
    throw new Error('Il file usa risorse esterne. Usa un .tex autonomo senza inclusioni o immagini.');
  }
  const readGroup = (text, start) => {
    if (text[start] !== '{') throw new Error('Argomento LaTeX mancante.');
    let depth = 1, end = start + 1;
    for (; end < text.length && depth; end++) {
      if (text[end] === '\\') { end++; continue; }
      if (text[end] === '{') depth++;
      if (text[end] === '}') depth--;
    }
    if (depth) throw new Error('Parentesi graffe non bilanciate nel file .tex.');
    return [text.slice(start + 1, end - 1), end];
  };
  const commands = (text, pattern, convert) => {
    let result = '', offset = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index < offset) continue;
      result += text.slice(offset, match.index);
      let start = match.index + match[0].length;
      while (/\s/.test(text[start] || '') && start < text.length) start++;
      const [argument, end] = readGroup(text, start);
      result += convert(argument, match); offset = end;
    }
    return result + text.slice(offset);
  };
  if (/\\providecommand\b/.test(source)) throw new Error('Usa \\newcommand al posto di \\providecommand per le macro matematiche.');
  const extracted = extractDefinitions(source);
  source = extracted.body;
  const mathDefinitions = extracted.definitions.replace(/\\[\[\]\(\)]|\$\$/g, '');
  let title = filename.replace(/\.tex$/i, '').replace(/[-_]/g, ' ');
  source = commands(source, /\\title\s*(?=\{)/g, argument => { title = argument; return ''; });
  const full = source.includes('\\begin{document}');
  if (full) {
    if (!source.includes('\\end{document}')) throw new Error('Manca \\end{document}.');
    source = source.split('\\begin{document}')[1].split('\\end{document}')[0];
  }
  const math = [];
  const environmentNames = ['equation\\*?', 'align\\*?', 'gather\\*?', 'multline\\*?', ...extracted.environments.map(name => name.replace(/\*/g, '\\*'))].join('|');
  const formulas = new RegExp(String.raw`\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\$)[^\n$]+\$|\\begin\{(${environmentNames})\}[\s\S]*?\\end\{\1\}`, 'g');
  source = source.replace(formulas, formula => {
    if (formula.startsWith('\\begin')) {
      formula = formula.replace(/^\\begin\{equation\*?\}([\s\S]*)\\end\{equation\*?\}$/, '\\[$1\\]');
      if (formula.startsWith('\\begin')) formula = '\\[' + formula.replace(/\{align\*?\}/g, '{aligned}').replace(/\{gather\*?\}/g, '{gathered}').replace(/\{multline\*?\}/g, '{gathered}') + '\\]';
    }
    if (extracted.definitions) {
      const display = formula.startsWith('\\[') || formula.startsWith('$$');
      const inner = formula.startsWith('$') ? formula.slice(display ? 2 : 1, display ? -2 : -1) : formula.slice(2, -2);
      formula = (display ? '\\[' : '\\(') + '\\begingroupSandbox\n' + mathDefinitions + '\n' + inner + '\n\\endgroup' + (display ? '\\]' : '\\)');
    }
    math.push(formula); return `\x00${math.length - 1}\x00`;
  });
  if (/(?<!\\)\$|\\[\[\]\(\)]/.test(source)) throw new Error('Una formula ha delimitatori mancanti o non bilanciati.');
  function prose(text) {
    text = commands(text, /\\(?:textbf|emph|textit|textnormal|textrm)\s*(?=\{)/g, (argument, match) => {
      const inner = prose(argument);
      return match[0].includes('textbf') ? `**${inner}**` : /emph|textit/.test(match[0]) ? `*${inner}*` : inner;
    });
    return text;
  }
  source = commands(source, /\\(chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?\s*(?=\{)/g, (argument, match) => '\n\n' + '#'.repeat(['chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'].indexOf(match[1]) + 1) + ' ' + prose(argument) + '\n\n');
  source = prose(source).replace(/\\maketitle\b/g, '').replace(/\\(?:newpage|clearpage|par)\b/g, '\n\n');
  const lists = [];
  source = source.replace(/\\(begin|end)\{(itemize|enumerate)\}|\\item\b(?:\[([^\]]*)\])?/g, (_, command, type, label) => {
    if (command === 'begin') { lists.push({type, count: 0}); return '\n\n'; }
    if (command === 'end') { if (lists.pop()?.type !== type) throw new Error('Lista LaTeX non bilanciata.'); return '\n\n'; }
    if (!lists.length) throw new Error('\\item fuori da una lista.');
    const list = lists.at(-1);
    if (lists.length > 1) throw new Error('Le liste annidate non sono ancora supportate.');
    return '\n' + (list.type === 'enumerate' ? `${++list.count}. ` : '- ') + (label ? label + ' ' : '');
  });
  if (lists.length) throw new Error('Lista LaTeX non chiusa.');
  const unknown = [...new Set(source.match(/\\[a-zA-Z]+/g) || [])];
  if (unknown.length) throw new Error('Comandi non supportati nel testo: ' + unknown.join(', ') + '. Le formule possono usare i comandi matematici LaTeX.');
  const cleanup = text => text.replace(/\\([%&#_$\{\}])/g, '$1').replace(/\\\\/g, '\n').replace(/~/g, ' ');
  source = cleanup(source).replace(/\x00(\d+)\x00/g, (_, index) => math[Number(index)]).replace(/\n{3,}/g, '\n\n').trim();
  title = cleanup(prose(title)).replace(/\*+/g, '').trim();
  if (!source) throw new Error('Il file .tex non contiene testo da pubblicare.');
  return {title, body: source};
}
