/* Worker do Monaco servido da MESMA origem do app.
   Antes o worker nascia de uma URL data:, que o service worker não controla:
   offline, o IntelliSense de JS/TS/CSS/JSON não carregava. Daqui, o
   importScripts passa pelo service worker e vem do cache runtime. */
self.MonacoEnvironment = { baseUrl: "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/" };
importScripts("https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs/base/worker/workerMain.js");
