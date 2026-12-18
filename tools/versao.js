#!/usr/bin/env node
/* Troca a versão do Nosso Code em todos os lugares de uma vez.
   Uso: node tools/versao.js 0.3.3 "Notas da versão"
   Sem argumentos: só confere se tudo está igual (sai com erro se não). */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const write = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);

const SOURCES = {
  'nosso-code-simulador.html': /const APP_VERSION="(\d+\.\d+\.\d+)";/,
  'sw.js': /const VERSION = "(\d+\.\d+\.\d+)";/,
  'version.json': /"version":"(\d+\.\d+\.\d+)"/,
  'package.json': /"version": "(\d+\.\d+\.\d+)"/,
};

function current() {
  const out = {};
  for (const [file, re] of Object.entries(SOURCES)) {
    const m = read(file).match(re);
    out[file] = m ? m[1] : null;
  }
  return out;
}

const [next, notes] = process.argv.slice(2);
if (!next) {
  const v = current();
  const values = new Set(Object.values(v));
  console.log(v);
  if (values.size !== 1 || values.has(null)) { console.error('Versões diferentes entre os arquivos.'); process.exit(1); }
  console.log('Versão consistente: ' + [...values][0]);
  process.exit(0);
}
if (!/^\d+\.\d+\.\d+$/.test(next)) { console.error('Use o formato 1.2.3'); process.exit(1); }
for (const [file, re] of Object.entries(SOURCES)) {
  let s = read(file);
  s = s.replace(re, m => m.replace(/\d+\.\d+\.\d+/, next));
  write(file, s);
}
if (notes) {
  const vj = JSON.parse(read('version.json'));
  vj.name = 'v' + next; vj.notes = notes;
  write('version.json', JSON.stringify(vj) + '\n');
} else {
  write('version.json', read('version.json').replace(/"name":"v\d+\.\d+\.\d+"/, '"name":"v' + next + '"'));
}
console.log('Versão agora: ' + next, current());
