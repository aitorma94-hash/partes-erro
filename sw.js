// Guarda la app en el móvil para que funcione sin cobertura (en obra, en un sótano…).
// Responde con lo guardado y, si hay red, lo actualiza para la próxima vez.
// Al cambiar cualquier archivo, sube VERSION para que los móviles cojan lo nuevo.
const VERSION = "partes-erro-3";
const ARCHIVOS = ["./", "index.html", "estilo.css", "app.js", "interpretar.js", "partes.js", "rellenar_pdf.js",
  "manifest.webmanifest", "icono-192.png", "icono-512.png", "plantillas/parte_semanal.pdf", "plantillas/parte_diario.pdf"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // auditoría: solo borra las copias antiguas de esta misma app en la caché del navegador
  e.waitUntil(caches.keys().then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const guardado = await cache.match(e.request, { ignoreSearch: true });
    const deRed = fetch(e.request).then((r) => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => guardado);
    return guardado || deRed;
  }));
});
