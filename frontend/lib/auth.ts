const TOKEN_COOKIE = "findai_token";
const ONE_DAY_IN_SECONDS = 60 * 60 * 24;

export function getToken(): string | null {
  if (typeof document === "undefined") {
    return null;
  }

  const cookie = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${TOKEN_COOKIE}=`));

  return cookie ? decodeURIComponent(cookie.split("=")[1]) : null;
}

export function setToken(token: string) {
  if (typeof document === "undefined") {
    return;
  }

  document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${ONE_DAY_IN_SECONDS}; samesite=lax`;
}

export function clearToken() {
  if (typeof document === "undefined") {
    return;
  }

  document.cookie = `${TOKEN_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

export function isAuthenticated() {
  return Boolean(getToken());
}

export const authCookieName = TOKEN_COOKIE;
