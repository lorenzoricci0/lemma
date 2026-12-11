import assert from 'node:assert/strict';
import {importTeX} from '../admin/tex.mjs';
import {renderMarkdown} from '../content.mjs';
const result = importTeX(String.raw`\documentclass{article}
\usepackage{amsmath}
\title{Limiti e continuità}
\begin{document}
\maketitle
% commento
\section{Definizione}
Una \textbf{funzione \emph{continua}} $f(x)$ e il 10\%.
\begin{equation}\frac{x+1}{2}\end{equation}
\begin{align*}x&=1\\ y&=2\end{align*}
\begin{enumerate}\item Prima\item Seconda\end{enumerate}
\end{document}`);
assert.equal(result.title, 'Limiti e continuità');
assert.ok(result.body.includes('**funzione *continua***'));
assert.ok(result.body.includes(String.raw`\[\frac{x+1}{2}\]`));
assert.ok(result.body.includes(String.raw`\begin{aligned}x&=1\\ y&=2\end{aligned}`));
assert.ok(renderMarkdown(result.body).includes('<ol>'));
assert.ok(!result.body.includes('documentclass'));
assert.ok(!result.body.includes('commento'));
assert.ok(result.body.includes('10%'));
assert.equal(importTeX('Testo $x$.', 'nuova-pagina.tex').title, 'nuova pagina');
for (const source of [String.raw`\providecommand{\x}{x} $\x$`, String.raw`\input{segreto}`, String.raw`\includegraphics{x}`, String.raw`\newcommand{\R}{R}`, String.raw`\begin{tabular}test\end{tabular}`, String.raw`\section{A`, String.raw`\begin{document}A`, 'Formula $x', String.raw`\[x`, '']) {
  assert.throws(() => importTeX(source));
}
assert.ok(renderMarkdown(importTeX('<script>alert(1)</script>').body).includes('&lt;script&gt;'));
console.log('Importazione TeX verificata: struttura, matematica, Unicode, errori e HTML sicuro.');

const custom = importTeX(String.raw`\documentclass{article}
\newcommand{\R}{\mathbb{R}}
\newcommand{\norm}[1]{\left\lVert #1\right\rVert}
\newcommand{\inner}[2][u]{\langle #1,#2\rangle}
\DeclareMathOperator{\rank}{rank}
\def\pair#1#2{(#1,#2)}
\newenvironment{sistema}{\begin{equation}\begin{aligned}}{\end{aligned}\end{equation}}
\newenvironment{miosistema}{\begin{sistema}}{\end{sistema}}
\newenvironment{etichettata}[1]{\begin{equation}\underbrace{#1}_{#1}+}{\end{equation}}
\begin{document}
\section{Norme}
Siano $x\in\R$ e $\norm{\pair{x}{y}}$, $\inner{v}$, $\inner[w]{z}$, $\rank A$.
\begin{miosistema}x&=1\\y&=2\end{miosistema}
\begin{etichettata}{a}b\end{etichettata}
\end{document}`);
assert.ok(custom.body.includes(String.raw`\newcommand{\R}{\mathbb{R}}`));
assert.ok(custom.body.includes(String.raw`\norm{\pair{x}{y}}`));
assert.ok(custom.body.includes(String.raw`\begin{miosistema}x&=1\\y&=2\end{miosistema}`));
assert.ok(custom.body.includes(String.raw`\begingroupSandbox`));
assert.equal(importTeX(String.raw`$\R$`).body, String.raw`$\R$`);
for (const source of [String.raw`\newcommand{\x}{a`, String.raw`\newenvironment{foo}{\[}{\]} \begin{foo}x`]) assert.throws(() => importTeX(source));
console.log('Definizioni native preservate e isolate per formula; sorgente non espanso.');

const delimiters = importTeX(String.raw`\newenvironment{eq}{\[}{\]} \begin{eq}x=1\end{eq}`);
assert.ok(delimiters.body.includes(String.raw`\newenvironment{eq}{}{}`));
assert.ok(!renderMarkdown(delimiters.body).includes('</p>\n<p>'));
