export type AuthSession = {
  idToken: string;
  expiresAt: number;
  email?: string;
};

type CognitoTokenResponse = {
  access_token: string;
  id_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
};

const sessionStorageKey = "spinthestudy_auth_session";
const codeVerifierStorageKey = "spinthestudy_pkce_verifier";
const codeStateStorageKey = "spinthestudy_pkce_state";

function base64UrlEncode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeJwtPayload<T>(token: string): T | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) {
      return null;
    }
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

function getConfig() {
  const domain = import.meta.env.VITE_COGNITO_DOMAIN?.replace(/^https?:\/\//, "") ?? "";
  const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID ?? "";
  const redirectUri = import.meta.env.VITE_COGNITO_REDIRECT_URI ?? window.location.origin;
  const logoutUri = import.meta.env.VITE_COGNITO_LOGOUT_URI ?? window.location.origin;

  if (!domain || !clientId) {
    return null;
  }

  return {
    domain,
    clientId,
    redirectUri,
    logoutUri,
  };
}

function readStoredSession(): AuthSession | null {
  const raw = window.localStorage.getItem(sessionStorageKey);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    window.localStorage.removeItem(sessionStorageKey);
    return null;
  }
}

function writeStoredSession(session: AuthSession | null) {
  if (!session) {
    window.localStorage.removeItem(sessionStorageKey);
    return;
  }
  window.localStorage.setItem(sessionStorageKey, JSON.stringify(session));
}

async function createCodeVerifier(): Promise<string> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function createCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(hash));
}

function createState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

function toSession(payload: CognitoTokenResponse): AuthSession {
  const claims = decodeJwtPayload<{ email?: string }>(payload.id_token);
  return {
    idToken: payload.id_token,
    expiresAt: Date.now() + payload.expires_in * 1000,
    email: claims?.email,
  };
}

async function fetchTokens(params: URLSearchParams): Promise<AuthSession> {
  const config = getConfig();
  if (!config) {
    throw new Error("Cognito 設定が不足しています。");
  }

  const response = await fetch(`https://${config.domain}/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<CognitoTokenResponse> & { error_description?: string };
  if (!response.ok || !payload.access_token || !payload.id_token || !payload.expires_in) {
    throw new Error(payload.error_description ?? "Cognito のトークン取得に失敗しました。");
  }

  return toSession(payload as CognitoTokenResponse);
}

export function isAuthConfigured() {
  return Boolean(getConfig());
}

export function getStoredSession() {
  return readStoredSession();
}

export async function getValidIdToken() {
  const session = readStoredSession();
  if (!session) {
    return null;
  }

  if (session.expiresAt > Date.now() + 60_000) {
    return session.idToken;
  }

  writeStoredSession(null);
  return null;
}

export async function signIn() {
  const config = getConfig();
  if (!config) {
    throw new Error("Cognito 設定が不足しています。");
  }

  const verifier = await createCodeVerifier();
  const challenge = await createCodeChallenge(verifier);
  const state = createState();
  window.sessionStorage.setItem(codeVerifierStorageKey, verifier);
  window.sessionStorage.setItem(codeStateStorageKey, state);

  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: config.redirectUri,
    scope: "openid email profile",
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
  });

  window.location.assign(`https://${config.domain}/oauth2/authorize?${params.toString()}`);
}

export async function completeSignInIfNeeded() {
  const config = getConfig();
  if (!config) {
    return readStoredSession();
  }

  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code) {
    return readStoredSession();
  }

  const expectedState = window.sessionStorage.getItem(codeStateStorageKey);
  const verifier = window.sessionStorage.getItem(codeVerifierStorageKey);
  if (!state || state !== expectedState || !verifier) {
    throw new Error("認証状態の検証に失敗しました。");
  }

  const session = await fetchTokens(
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      code,
      redirect_uri: config.redirectUri,
      code_verifier: verifier,
    }),
  );

  writeStoredSession(session);
  window.sessionStorage.removeItem(codeVerifierStorageKey);
  window.sessionStorage.removeItem(codeStateStorageKey);

  url.searchParams.delete("code");
  url.searchParams.delete("state");
  window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);

  return session;
}

export async function loadSession() {
  await completeSignInIfNeeded();
  const token = await getValidIdToken();
  if (!token) {
    return null;
  }
  return readStoredSession();
}

export function signOut() {
  const config = getConfig();
  writeStoredSession(null);
  window.sessionStorage.removeItem(codeVerifierStorageKey);
  window.sessionStorage.removeItem(codeStateStorageKey);

  if (!config) {
    window.location.assign(window.location.origin);
    return;
  }

  const params = new URLSearchParams({
    client_id: config.clientId,
    logout_uri: config.logoutUri,
  });
  window.location.assign(`https://${config.domain}/logout?${params.toString()}`);
}
