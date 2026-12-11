// Legge le definizioni senza espanderle: la matematica è interpretata da MathJax.
export function extractDefinitions(source) {
  const definitions = [], environments = [];
  const skip = index => { while (/\s/.test(source[index] || '') && index < source.length) index++; return index; };
  function group(index, open = '{', close = '}') {
    index = skip(index);
    if (source[index] !== open) throw new Error('Argomento mancante nella definizione LaTeX.');
    const start = index + 1; let level = 1, braces = 0;
    for (index++; index < source.length; index++) {
      const char = source[index];
      if (char === '\\') { index++; continue; }
      if (open === '[') {
        if (char === '{') braces++;
        if (char === '}') braces--;
        if (braces) continue;
      }
      if (char === open) level++;
      if (char === close && --level === 0) return {value: source.slice(start, index), end: index + 1};
    }
    throw new Error('Definizione LaTeX con parentesi non bilanciate.');
  }
  let body = '', offset = 0;
  for (const match of source.matchAll(/\\(newcommand|renewcommand|DeclareMathOperator|newenvironment|renewenvironment|def|let)\*?(?![a-zA-Z])/g)) {
    if (match.index < offset) continue;
    body += source.slice(offset, match.index);
    let index = skip(match.index + match[0].length), name;
    if (source[index] === '{') { const arg = group(index); name = arg.value; index = arg.end; }
    else {
      const token = source.slice(index).match(/^\\[a-zA-Z]+/);
      if (!token) throw new Error('Nome della macro non valido.');
      name = token[0]; index += name.length;
    }
    if (match[1].endsWith('environment')) {
      if (!/^[a-zA-Z][a-zA-Z0-9*]*$/.test(name)) throw new Error('Nome di ambiente non valido.');
      environments.push(name);
    }
    index = skip(index);
    if (match[1] === 'let') {
      if (source[index] === '=') index = skip(index + 1);
      const token = source.slice(index).match(/^(?:\\[a-zA-Z]+|\\.|[^\s])/);
      if (!token) throw new Error('Definizione \\let incompleta.');
      index += token[0].length;
    } else {
      if (match[1] === 'def') {
        while (source[index] !== '{' && index < source.length) index++;
      } else {
        for (let count = 0; count < 2 && source[index] === '['; count++) index = skip(group(index, '[', ']').end);
      }
      index = group(index).end;
      if (match[1].endsWith('environment')) index = group(index).end;
    }
    definitions.push(source.slice(match.index, index)); offset = index;
  }
  return {body: body + source.slice(offset), definitions: definitions.join('\n'), environments: [...new Set(environments)]};
}
