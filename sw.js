/* Nosso Code — service worker
   HTML e version.json: network-first (nunca servir versão velha para sempre).
   Assets próprios e Monaco (CDN): cache-first com cache runtime, para abrir
   offline depois da primeira visita. Atualização só ativa quando a pessoa
   toca em "Atualizar agora" (mensagem SKIP_WAITING) — nunca no meio do trabalho. */
const VERSION = "0.6.2";
const SHELL_CACHE = "nosso-code-shell-" + VERSION;
/* v2: o v1 podia ter guardado resposta quebrada do CDN (pedido "opaco" não
   mostra o status) e o editor não abria mais. Trocar o nome joga o v1 fora. */
const RUNTIME_CACHE = "nosso-code-runtime-v2";
/* sem estes o app não abre offline: se um falhar, a instalação falha (e tenta
   de novo depois) em vez de instalar um service worker com cache vazio */
const CRITICAL = [
  "./",
  "./nosso-code-simulador.html",
  "./monaco-worker.js"
];
const SHELL = [
  "./index.html",
  "./manifest.webmanifest",
  "./version.json",
  "./favicon.ico",
  "./favicon-32.png",
  "./apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async cache => {
      await cache.addAll(CRITICAL);
      await Promise.allSettled(SHELL.map(u => cache.add(u)));
    })
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => (k.startsWith("nosso-code-shell-") && k !== SHELL_CACHE) ||
                         (k.startsWith("nosso-code-runtime-") && k !== RUNTIME_CACHE))
            .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data && event.data.type === "GET_VERSION") {
    event.ports[0] && event.ports[0].postMessage({ version: VERSION });
  }
});

function isHtmlOrVersion(url, request) {
  return request.mode === "navigate" ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("version.json");
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // APIs (GitHub, Open VSX) nunca passam por cache.
  if (url.hostname === "api.github.com" || url.hostname === "open-vsx.org" ||
      url.hostname.endsWith("eclipsecontent.org")) return;

  // Monaco via CDN: cache-first + runtime (offline depois da 1ª visita).
  if (url.hostname === "cdn.jsdelivr.net") {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async cache => {
        const hit = await cache.match(request.url);
        if (hit) return hit;
        // pede em modo CORS (o jsDelivr libera): assim dá para ver o status e
        // nunca guardar um erro como se fosse o Monaco
        const res = await fetch(new Request(request.url, { mode: "cors", credentials: "omit" }));
        if (res && res.ok) cache.put(request.url, res.clone());
        return res;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (isHtmlOrVersion(url, request)) {
    // Network-first: versão nova aparece; offline, cai para o shell em cache.
    event.respondWith(
      fetch(request)
        .then(res => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then(c => c.put(request, clone)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(request, { ignoreSearch: true });
          if (hit) return hit;
          if (request.mode === "navigate") {
            const shell = await caches.match("./nosso-code-simulador.html");
            if (shell) return shell;
          }
          throw new Error("offline");
        })
    );
    return;
  }

  // Demais assets próprios (ícones, manifest): cache-first, atualiza em fundo.
  event.respondWith(
    caches.match(request).then(hit => {
      const network = fetch(request).then(res => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then(c => c.put(request, clone)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || network;
    })
  );
});
