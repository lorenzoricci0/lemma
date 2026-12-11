window.MathJax = {
  loader: {load: ['ui/safe', '[tex]/begingroup']},
  tex: {
    packages: {'[+]': ['begingroup'], '[-]': ['noundefined']},
    maxMacros: 10000,
    inlineMath: [['\\(', '\\)'], ['$', '$']],
    displayMath: [['\\[', '\\]'], ['$$', '$$']],
    processEscapes: true
  }
};
