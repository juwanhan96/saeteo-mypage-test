export interface Env {
  DB: D1Database;
  /** 쉼표로 구분한 허용 Origin (wrangler.toml [vars]). */
  ALLOWED_ORIGINS?: string;
  /** 온통청년 OPEN API 인증키. 있으면 실제 어댑터, 없으면 스텁(policies/index.ts). 시크릿으로만 주입. */
  POLICY_API_KEY?: string;
  CONTACT_RATE_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
  CONTACT_PREVIEW?: string;
  CONTACT_GMAIL_ADDRESS?: string;
  CONTACT_GMAIL_CLIENT_ID?: string;
  CONTACT_GMAIL_CLIENT_SECRET?: string;
  CONTACT_GMAIL_REFRESH_TOKEN?: string;
}
