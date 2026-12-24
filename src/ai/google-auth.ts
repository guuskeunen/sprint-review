import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ModelError } from './model.ts';

/**
 * Signing in to Google Cloud without Google's libraries: a service account key, or the user
 * credentials gcloud keeps (gcloud auth application-default login). These are the two kinds of
 * Application Default Credentials file; the token each gives lasts an hour, so GoogleToken gets
 * a new one before it runs out.
 */
export type GoogleCredentials =
  | { kind: 'service_account'; file: string; account: string; privateKey: string; tokenUri: string; projectId: string | null }
  | { kind: 'authorized_user'; file: string; account: string; clientId: string; clientSecret: string; refreshToken: string; projectId: string | null };

const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const FIX = 'Set GOOGLE_APPLICATION_CREDENTIALS to a service account key file (JSON), or run: gcloud auth application-default login';

/** Where gcloud keeps application default credentials, as gcloud itself finds its folder. */
function defaultFile(env: NodeJS.ProcessEnv): string {
  const dir = env.CLOUDSDK_CONFIG ?? (process.platform === 'win32' && env.APPDATA ? join(env.APPDATA, 'gcloud') : join(env.HOME ?? homedir(), '.config', 'gcloud'));
  return join(dir, 'application_default_credentials.json');
}

/** The credentials file GOOGLE_APPLICATION_CREDENTIALS names, or else gcloud's. Throws what to do when there is none. */
export function googleCredentials(env: NodeJS.ProcessEnv = process.env): GoogleCredentials {
  const named = env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const file = named || defaultFile(env);
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
    if (!named && missing) throw new ModelError(`No Google credentials. ${FIX}.`);
    throw new ModelError(`GOOGLE_APPLICATION_CREDENTIALS: ${missing ? `${file} does not exist` : `${file} is not a credentials file (${(e as Error).message})`}. ${FIX}.`);
  }
  const text = (k: string) => (typeof data[k] === 'string' && data[k] ? (data[k] as string) : null);
  const projectId = text('project_id') ?? text('quota_project_id');
  if (data.type === 'service_account') {
    const account = text('client_email');
    const privateKey = text('private_key');
    if (!account || !privateKey) throw new ModelError(`${file} is a service account key without client_email or private_key. Download a new key in the Google Cloud console (IAM, Service accounts, Keys).`);
    return { kind: 'service_account', file, account, privateKey, tokenUri: text('token_uri') ?? TOKEN_URI, projectId };
  }
  if (data.type === 'authorized_user') {
    const clientId = text('client_id');
    const clientSecret = text('client_secret');
    const refreshToken = text('refresh_token');
    if (!clientId || !clientSecret || !refreshToken) throw new ModelError(`${file} is incomplete. Run gcloud auth application-default login again.`);
    return { kind: 'authorized_user', file, account: 'your gcloud login', clientId, clientSecret, refreshToken, projectId };
  }
  throw new ModelError(`${file} holds ${typeof data.type === 'string' ? `${data.type} credentials` : 'no credentials type'}, which sprint-review can't use yet. Use a service account key file (in GitHub Actions: google-github-actions/auth with credentials_json), or gcloud auth application-default login.`);
}

/** Renew this long before the token runs out, so a call never starts with one about to expire. */
const MARGIN_MS = 5 * 60_000;

/** An access token for Google Cloud, kept while it lasts and fetched again before it runs out. */
export class GoogleToken {
  private readonly credentials: GoogleCredentials;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private current: { token: string; until: number } | null = null;
  private pending: Promise<string> | null = null;

  constructor(credentials: GoogleCredentials, fetchImpl: typeof fetch = fetch, now: () => number = Date.now) {
    this.credentials = credentials;
    this.fetchImpl = fetchImpl;
    this.now = now;
  }

  get(): Promise<string> {
    if (this.current && this.now() < this.current.until - MARGIN_MS) return Promise.resolve(this.current.token);
    this.pending ??= this.fetchToken().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async fetchToken(): Promise<string> {
    const c = this.credentials;
    const url = c.kind === 'service_account' ? c.tokenUri : TOKEN_URI;
    const form: Record<string, string> = c.kind === 'service_account'
      ? { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: this.assertion(c) }
      : { grant_type: 'refresh_token', client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken };
    const started = this.now();
    const res = await this.fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(30_000) });
    const text = await res.text();
    if (!res.ok) throw new ModelError(`Google sign-in failed for ${c.account} (${res.status}): ${text.replace(/\s+/g, ' ').slice(0, 200)}. Check the credentials in ${c.file}: the key may be deleted or the account disabled.`);
    const data = JSON.parse(text) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new ModelError(`Google sign-in for ${c.account} returned no access token.`);
    this.current = { token: data.access_token, until: started + (data.expires_in ?? 3600) * 1000 };
    return data.access_token;
  }

  /** A JWT signed with the service account's key, which Google trades for an access token. */
  private assertion(c: Extract<GoogleCredentials, { kind: 'service_account' }>): string {
    const iat = Math.floor(this.now() / 1000);
    const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: c.account, scope: SCOPE, aud: c.tokenUri, iat, exp: iat + 3600 })}`;
    let signature: string;
    try {
      signature = createSign('RSA-SHA256').update(unsigned).sign(c.privateKey, 'base64url');
    } catch (e) {
      throw new ModelError(`The private key in ${c.file} can't sign (${(e as Error).message}). Download a new key for ${c.account}.`);
    }
    return `${unsigned}.${signature}`;
  }
}
