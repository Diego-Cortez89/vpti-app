export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

// Konfigurasi server (environment variable) belum lengkap/valid. Dijawab 503 dengan pesan jelas,
// bukan 500 generik, agar mudah didiagnosis. Pesan tidak pernah berisi nilai secret.
export class ConfigError extends HttpError {
  constructor(message: string) { super(503, message); this.name = "ConfigError"; }
}
