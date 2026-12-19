/* Pasta falsa em memória que imita a File System Access API (handles de
   pasta e arquivo), para testar o modo pasta sem tocar no disco.
   Uso no navegador: await page.evaluate(PASTA_FALSA); depois
   window.criarPastaFalsa("meu-projeto"). "Por fora" = mexer direto nela
   (escrever, mkdir, apagar), como faria o terminal ou o Explorador do Windows. */
const PASTA_FALSA = `(() => {
  let relogio = Date.now();
  const naoAchou = () => new DOMException('não existe', 'NotFoundError');
  class Arq {
    constructor(nome, conteudo, pai) { this.kind = 'file'; this.name = nome; this.pai = pai; this.set(conteudo); }
    set(c) { this.bytes = typeof c === 'string' ? new TextEncoder().encode(c) : new Uint8Array(c || []); this.lastModified = ++relogio; }
    async getFile() { return new File([this.bytes], this.name, { lastModified: this.lastModified }); }
    async createWritable() {
      const partes = [], eu = this;
      return { async write(d) { partes.push(d); }, async close() { const b = new Blob(partes); eu.set(new Uint8Array(await b.arrayBuffer())); } };
    }
    async isSameEntry(o) { return o === this; }
    async queryPermission() { return 'granted'; }
    async requestPermission() { return 'granted'; }
    async move(a, b) { return moverEntrada(this, a, b); }
  }
  class Dir {
    constructor(nome, pai) { this.kind = 'directory'; this.name = nome; this.pai = pai || null; this.filhos = new Map(); }
    async *values() { for (const v of [...this.filhos.values()]) yield v; }
    async *entries() { for (const v of [...this.filhos.values()]) yield [v.name, v]; }
    async *keys() { for (const v of [...this.filhos.keys()]) yield v; }
    async getDirectoryHandle(n, o = {}) {
      let d = this.filhos.get(n);
      if (!d) { if (!o.create) throw naoAchou(); d = new Dir(n, this); this.filhos.set(n, d); }
      else if (d.kind !== 'directory') throw new DOMException('é arquivo', 'TypeMismatchError');
      return d;
    }
    async getFileHandle(n, o = {}) {
      let f = this.filhos.get(n);
      if (!f) { if (!o.create) throw naoAchou(); f = new Arq(n, '', this); this.filhos.set(n, f); }
      else if (f.kind !== 'file') throw new DOMException('é pasta', 'TypeMismatchError');
      return f;
    }
    async removeEntry(n, o = {}) {
      const x = this.filhos.get(n); if (!x) throw naoAchou();
      if (x.kind === 'directory' && x.filhos.size && !o.recursive) throw new DOMException('pasta com coisas', 'InvalidModificationError');
      this.filhos.delete(n);
    }
    async isSameEntry(o) { return o === this; }
    async queryPermission() { return 'granted'; }
    async requestPermission() { return 'granted'; }
    async move(a, b) { return moverEntrada(this, a, b); }
  }
  function moverEntrada(x, a, b) {
    let destino = x.pai, nome = x.name;
    if (typeof a === 'string') nome = a; else if (a) { destino = a; if (typeof b === 'string') nome = b; }
    if (destino.filhos.has(nome) && destino.filhos.get(nome) !== x) throw new DOMException('já existe', 'InvalidModificationError');
    x.pai.filhos.delete(x.name); x.name = nome; x.pai = destino; destino.filhos.set(nome, x);
    if (x.kind === 'file') x.lastModified = ++relogio;
  }
  window.criarPastaFalsa = (nome, semMove) => {
    const raiz = new Dir(nome);
    const achar = (caminho, criar) => {
      const partes = caminho.split('/'); let d = raiz;
      for (const p of partes.slice(0, -1)) {
        let n = d.filhos.get(p);
        if (!n) { if (!criar) return null; n = new Dir(p, d); d.filhos.set(p, n); }
        d = n;
      }
      return { d, nome: partes[partes.length - 1] };
    };
    if (semMove) { Arq.prototype.move = undefined; Dir.prototype.move = undefined; }
    raiz.escrever = (caminho, conteudo) => {
      const { d, nome } = achar(caminho, true);
      const f = d.filhos.get(nome);
      if (f) f.set(conteudo); else d.filhos.set(nome, new Arq(nome, conteudo, d));
    };
    raiz.mkdir = caminho => { achar(caminho + '/x', true); };
    raiz.apagar = caminho => { const r = achar(caminho); if (r) r.d.filhos.delete(r.nome); };
    raiz.ler = caminho => { const r = achar(caminho); const f = r && r.d.filhos.get(r.nome); return f && f.kind === 'file' ? new TextDecoder().decode(f.bytes) : null; };
    raiz.existe = caminho => { const r = achar(caminho); return !!(r && r.d.filhos.get(r.nome)); };
    raiz.lista = () => { const out = []; const andar = (d, pre) => { for (const x of d.filhos.values()) { const p = pre ? pre + '/' + x.name : x.name; out.push(x.kind === 'directory' ? p + '/' : p); if (x.kind === 'directory') andar(x, p); } }; andar(raiz, ''); return out.sort(); };
    return raiz;
  };
})()`;
module.exports = { PASTA_FALSA };
