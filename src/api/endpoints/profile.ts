import { requireUserId } from '@/backend/lib/authUser';
import { supabase } from '@/backend/lib/supabase';
import { svc } from '@/backend';
import type { User } from '@/types/api';

import { validationError } from '../client';
import type { PickedFile } from '../multipart';
import { me } from './auth';

export interface ProfilePayload {
  name: string;
  /** Blank releases the handle. */
  username?: string | null;
  email: string;
  phone?: string | null;
}

async function patchUser(updates: Record<string, unknown>, label: string): Promise<User> {
  const userId = await requireUserId();
  const { error } = await supabase.from('users').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', userId);
  if (error) {
    if (error.code === '23505') throw validationError(/username/i.test(error.message) ? 'username' : 'email', 'That is already taken.');
    throw error;
  }
  svc.activity.log({ action: 'updated', subject_type: 'profile', subject_id: userId, subject_label: label }).catch(() => {});
  return me();
}

/** A changed email goes through Supabase Auth, which mails a confirmation to the new address. */
export async function updateProfile(payload: ProfilePayload): Promise<User> {
  if (!payload.name.trim()) throw validationError('name', 'Enter your name.');
  const current = await me();
  const email = payload.email.trim();
  if (email && email !== current.email) {
    const { error } = await supabase.auth.updateUser({ email });
    if (error) throw validationError('email', error.message);
  }
  return patchUser(
    { name: payload.name.trim(), username: payload.username?.trim() || null, phone: payload.phone?.trim() || null },
    payload.name.trim(),
  );
}

/** JPEG, PNG or WebP up to 5 MB, to the public `avatars` bucket; replaces whatever was there. */
export async function uploadAvatar(file: PickedFile): Promise<User> {
  const userId = await requireUserId();
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) throw validationError('avatar', 'Use a JPEG, PNG or WebP image.');
  const body = await (await fetch(file.uri)).arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) throw validationError('avatar', 'File is too large. Maximum size is 5 MB.');
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType: file.type || 'image/jpeg', upsert: true });
  if (error) throw error;
  const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
  return patchUser({ avatar_path: url }, 'Profile photo');
}

export async function removeAvatar(): Promise<User> {
  return patchUser({ avatar_path: null }, 'Profile photo');
}

export interface PasswordPayload {
  password: string;
  password_confirmation: string;
}

export async function changePassword(payload: PasswordPayload): Promise<void> {
  if (payload.password.length < 8) throw validationError('password', 'Use at least 8 characters.');
  if (payload.password !== payload.password_confirmation) throw validationError('password', 'The password field confirmation does not match.');
  const { data, error } = await supabase.auth.updateUser({ password: payload.password });
  if (error) throw validationError('password', error.message);
  svc.activity.log({ action: 'updated', subject_type: 'password', subject_id: data.user?.id, subject_label: 'Password' }).catch(() => {});
}
