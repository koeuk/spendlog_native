import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { normalizePermissions } from '@/backend/lib/permissions';
import { supabase } from '@/backend/lib/supabase';
import { sessionService } from '@/backend/services/sessionService';
import type { AuthResponse, Currency, RoleName, User, UserStatus } from '@/types/api';

import { ApiError, validationError } from '../client';

type Row = Record<string, any>;

const PROFILE_COLUMNS =
  'id, name, username, email, phone, avatar_path, role, permissions, status, preferred_currency, button_color, body_color, created_at';

export function mapUser(row: Row, authUser?: { email?: string | null; email_confirmed_at?: string | null; created_at?: string } | null): User {
  const role = (row.role ?? 'user') as RoleName;
  const status = (row.status ?? 'active') as UserStatus;
  return {
    uuid: row.id,
    name: row.name ?? '',
    username: row.username ?? null,
    email: row.email ?? authUser?.email ?? '',
    phone: row.phone ?? null,
    avatar_url: row.avatar_path ?? null,
    is_admin: status === 'active' && (role === 'admin' || role === 'super_admin'),
    role,
    status,
    permissions: normalizePermissions(row.permissions ?? []),
    preferences: {
      currency: (row.preferred_currency as Currency) ?? null,
      button_color: row.button_color ?? null,
      body_color: row.body_color ?? null,
    },
    // Supabase refuses sign-in until the email is confirmed, so a signed-in account is confirmed.
    email_verified_at: authUser ? (authUser.email_confirmed_at ?? null) : (row.created_at ?? null),
    created_at: row.created_at ?? authUser?.created_at ?? '',
  };
}

async function profileFor(userId: string): Promise<Row> {
  const { data, error } = await supabase.from('users').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError('Your account profile is missing. Contact an administrator.', 401);
  return data;
}

export interface LoginPayload {
  /** The account's email or username; a username is resolved to its email first. */
  email: string;
  password: string;
  device_name?: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
  device_name?: string;
}

async function resolveEmail(identifier: string): Promise<string> {
  const value = identifier.trim();
  if (!value || value.includes('@')) return value;
  const { data } = await supabase.rpc('get_email_by_username', { p_username: value });
  return typeof data === 'string' && data ? data : value;
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const email = await resolveEmail(payload.email);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: payload.password });
  if (error) {
    if (/confirm/i.test(error.message)) throw validationError('email', 'Confirm your email before signing in.');
    // Same message for a wrong password and an unknown account.
    throw validationError('email', 'These credentials do not match our records.');
  }
  const profile = await profileFor(data.user.id);
  if (profile.status && profile.status !== 'active') {
    await supabase.auth.signOut({ scope: 'local' });
    throw validationError('email', 'This account is not active.');
  }
  sessionService.record(data.user.id, { signInAt: data.user.last_sign_in_at }).catch(() => {});
  return { token: data.session.access_token, user: mapUser(profile, data.user) };
}

/** Where Google sends the browser back to: `spendlog://auth/callback`, or this site's `/auth/callback` on the web. */
export const GOOGLE_REDIRECT_PATH = 'auth/callback';

/**
 * Signs in with Google through Supabase: opens Google's page in a browser
 * sheet (a popup on the web), then trades the returned code for a session.
 * Resolves `null` when the person closes the sheet without signing in.
 */
export async function loginWithGoogle(): Promise<AuthResponse | null> {
  const redirectTo = Linking.createURL(GOOGLE_REDIRECT_PATH);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data.url) throw new ApiError(error?.message ?? 'Google sign-in is not available right now.', 400);

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null;

  const { queryParams } = Linking.parse(result.url);
  const failure = queryParams?.error_description ?? queryParams?.error;
  if (failure) throw new ApiError(String(failure), 400);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) throw new ApiError('Google did not return a sign-in code. Try again.', 400);

  const exchanged = await supabase.auth.exchangeCodeForSession(code);
  if (exchanged.error) throw new ApiError(exchanged.error.message, 400);
  const { user, session } = exchanged.data;
  const profile = await profileFor(user.id);
  if (profile.status && profile.status !== 'active') {
    await supabase.auth.signOut({ scope: 'local' });
    throw new ApiError('This account is not active.', 403);
  }
  sessionService.record(user.id, { signInAt: user.last_sign_in_at }).catch(() => {});
  return { token: session.access_token, user: mapUser(profile, user) };
}

/**
 * Creates the account. With email confirmation on, Supabase returns no
 * session: the caller then shows the six-digit code screen.
 */
export async function register(payload: RegisterPayload): Promise<AuthResponse | { pendingEmail: string }> {
  if (payload.password !== payload.password_confirmation) {
    throw validationError('password', 'The password field confirmation does not match.');
  }
  const { data, error } = await supabase.auth.signUp({
    email: payload.email.trim(),
    password: payload.password,
    options: { data: { name: payload.name.trim() } },
  });
  if (error) throw validationError('email', error.message);
  if (!data.session || !data.user) return { pendingEmail: payload.email.trim() };
  const profile = await profileFor(data.user.id);
  return { token: data.session.access_token, user: mapUser(profile, data.user) };
}

export async function me(): Promise<User> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new ApiError('Unauthenticated.', 401);
  const profile = await profileFor(data.user.id);
  return mapUser(profile, data.user);
}

export async function logout(): Promise<void> {
  await supabase.auth.signOut({ scope: 'local' });
}

export interface VerifyEmailResponse {
  message: string;
  user: User;
}

/** Confirms the sign-up with the six-digit code from the confirmation email. */
export async function verifyEmail(code: string, email?: string): Promise<VerifyEmailResponse> {
  const address = email ?? (await supabase.auth.getUser()).data.user?.email ?? '';
  const { data, error } = await supabase.auth.verifyOtp({ email: address, token: code.trim(), type: 'signup' });
  if (error || !data.user) throw validationError('code', 'That code is invalid or has expired.');
  const profile = await profileFor(data.user.id);
  return { message: 'Email verified.', user: mapUser(profile, data.user) };
}

export async function resendVerificationCode(email?: string): Promise<{ message: string }> {
  const address = email ?? (await supabase.auth.getUser()).data.user?.email ?? '';
  const { error } = await supabase.auth.resend({ type: 'signup', email: address });
  if (error) throw validationError('code', error.message);
  return { message: 'A new code has been sent.' };
}

/**
 * Mails a recovery code. The Supabase "Reset password" email template must
 * include `{{ .Token }}` for the native code screen to work.
 */
export async function forgotPassword(identifier: string): Promise<void> {
  const email = await resolveEmail(identifier);
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) throw validationError('email', error.message);
}

export interface ResetPasswordPayload {
  email: string;
  code: string;
  password: string;
  password_confirmation: string;
}

/** Trades the recovery code for a session, sets the new password, then signs out again. */
export async function resetPassword(payload: ResetPasswordPayload): Promise<void> {
  if (payload.password !== payload.password_confirmation) {
    throw validationError('password', 'The password field confirmation does not match.');
  }
  const email = await resolveEmail(payload.email);
  const { error } = await supabase.auth.verifyOtp({ email, token: payload.code.trim(), type: 'recovery' });
  if (error) throw validationError('code', 'That code is invalid or has expired.');
  const update = await supabase.auth.updateUser({ password: payload.password });
  if (update.error) throw validationError('password', update.error.message);
  await supabase.auth.signOut({ scope: 'local' });
}
