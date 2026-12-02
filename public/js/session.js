import { currentUser, login, signup } from './api.js';

const TOKEN_KEY = 'accessToken';

export function saveSession(token) {
  window.sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearSession() {
  window.sessionStorage.removeItem(TOKEN_KEY);
}

export function hasSession() {
  return Boolean(window.sessionStorage.getItem(TOKEN_KEY));
}

export async function signIn(credentials) {
  const result = await login(credentials);
  saveSession(result.token);
  return result.user;
}

export async function signUp(details) {
  const result = await signup(details);
  saveSession(result.token);
  return result.user;
}

export { currentUser };
