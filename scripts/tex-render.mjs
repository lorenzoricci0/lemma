// La compilazione usa esattamente il parser impiegato dall'anteprima.
import {importTeX} from '../admin/tex.mjs';
let input = '';
for await (const chunk of process.stdin) input += chunk;
try {
  const documents = JSON.parse(input).map(doc => typeof doc.tex === 'string' ? {...doc, ...importTeX(doc.tex, doc.filename)} : doc);
  process.stdout.write(JSON.stringify(documents));
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
