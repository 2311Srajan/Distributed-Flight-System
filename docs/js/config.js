/* Public config, no secrets.
 * aiProxyUrl: the shared Cloudflare Worker (proxy/worker.js). The Gemini key lives there as a server secret.
 * The app only uses it once the deployed worker reports that it supports the "flights" mode. */
self.AASMAAN_CONFIG = {
  aiProxyUrl: 'https://bolregister-ai.09srajanmishra.workers.dev/',
  apiBase: ''   // e.g. 'http://localhost:8080' for a local booking-service; can also be set in Settings
};
