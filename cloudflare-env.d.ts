declare namespace Cloudflare {
  interface Env {
    RESEND_API_KEY?: string;
    KEPLER_MAIL_FROM?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}

declare const __KEPLER_PORTABLE_DEV__: boolean;
