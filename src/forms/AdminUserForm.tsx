import { Camera, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { PERMISSION_GROUPS, togglePermissions } from '@/backend/lib/permissions';
import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { FormActions } from '@/components/FormActions';
import { FormScreen } from '@/components/FormScreen';
import { Input } from '@/components/Input';
import { OptionPicker } from '@/components/OptionPicker';
import { PillButton } from '@/components/PillButton';
import { Txt } from '@/components/Txt';
import { useAdminUserAvatar, useDeleteAdminUser, useSaveAdminUser } from '@/hooks/admin';
import { useForm } from '@/hooks/useForm';
import { useT } from '@/i18n';
import { useSessionStore } from '@/store/session';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';
import type { AdminUser, RoleName, UserStatus } from '@/types/api';
import { confirm } from '@/utils/confirm';
import { pickImage } from '@/utils/pickImage';

const ROLES: { value: Exclude<RoleName, 'super_admin'>; label: string }[] = [
  { value: 'user', label: 'User' },
  { value: 'admin', label: 'Admin' },
];

export const STATUSES: { value: UserStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];

const GROUPS = PERMISSION_GROUPS as Record<string, { value: string; label: string }[]>;

interface AdminUserFormProps {
  title: string;
  /** The account being edited. Accounts are created by signing up, never here. */
  user: AdminUser;
  /** Called once the account is saved or deleted; the page leaves. */
  onDone: () => void;
}

/**
 * An account, as an admin sees it: name, role, status, photo and — for an
 * ordinary user — exactly which permissions it holds. Admins hold every one,
 * so the list is only shown for the `user` role.
 */
export function AdminUserForm({ title, user, onDone }: AdminUserFormProps) {
  const t = useT();
  const theme = useTheme();
  const me = useSessionStore((state) => state.user);
  const save = useSaveAdminUser();
  const remove = useDeleteAdminUser();
  const avatar = useAdminUserAvatar();
  const owner = user.role === 'super_admin';
  const form = useForm({
    name: user.name,
    email: user.email,
    role: (user.role === 'admin' ? 'admin' : 'user') as Exclude<RoleName, 'super_admin'>,
    status: user.status,
    permissions: user.permissions,
  });

  const submit = () =>
    form.submit(
      async () => {
        const { name, email, role, status, permissions } = form.values;
        await save.mutateAsync({ uuid: user.uuid, payload: { name: name.trim(), email, role, status }, permissions: role === 'user' ? permissions : undefined });
        toast(t('User updated.'), 'success');
        onDone();
      },
      () => ({ name: form.values.name.trim() ? undefined : t('Enter a name.') }),
    );

  const destroy = async () => {
    const ok = await confirm({ title: t('Delete this user?'), message: user.email, confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(user.uuid);
      toast(t('User deleted.'), 'success');
      onDone();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const choosePhoto = async () => {
    const file = await pickImage();
    if (!file) return;
    try {
      await avatar.upload.mutateAsync({ uuid: user.uuid, file });
      toast(t('Photo updated.'), 'success');
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const removePhoto = async () => {
    try {
      await avatar.remove.mutateAsync(user.uuid);
      toast(t('Photo removed.'), 'success');
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const toggle = (key: string, on: boolean) => form.set('permissions', togglePermissions(form.values.permissions, [key], on) as string[]);
  const isSelf = me?.uuid === user.uuid;

  return (
    <FormScreen
      title={title}
      footer={
        <FormActions
          saveLabel={t('Save')}
          onSave={submit}
          saving={form.submitting}
          deleteLabel={owner || isSelf ? undefined : t('Delete')}
          onDelete={owner || isSelf ? undefined : destroy}
          deleting={remove.isPending}
        />
      }>
      <View style={styles.form}>
        <View style={styles.photoRow}>
          <Avatar name={user.name} url={user.avatar_url} size={56} />
          <View style={styles.photoButtons}>
            <PillButton label={t('Choose a photo')} icon={Camera} variant="tonal" size="sm" onPress={() => void choosePhoto()} loading={avatar.upload.isPending} />
            {user.avatar_url ? <PillButton label={t('Remove')} icon={Trash2} variant="ghost" size="sm" onPress={() => void removePhoto()} loading={avatar.remove.isPending} /> : null}
          </View>
        </View>
        <Input label={t('Name')} value={form.values.name} onChangeText={(text) => form.set('name', text)} error={form.errors.name} />
        <Input label={t('Email')} value={form.values.email} editable={false} hint={t('People change their own email from their profile.')} />
        {owner ? (
          <Txt variant="label" faint={0.5}>
            {t('This is the owner account; its role cannot be changed here.')}
          </Txt>
        ) : (
          <>
            <OptionPicker label={t('Role')} value={form.values.role} onChange={(value) => form.set('role', value)} options={ROLES.map((role) => ({ value: role.value, label: t(role.label) }))} />
            <OptionPicker label={t('Status')} value={form.values.status} onChange={(value) => form.set('status', value)} options={STATUSES.map((status) => ({ value: status.value, label: t(status.label) }))} />
          </>
        )}
        {!owner && form.values.role === 'user' ? (
          <View style={styles.permissions}>
            <Txt variant="heading">{t('Permissions')}</Txt>
            <Txt variant="label" faint={0.55}>
              {t('Turning on an action also turns on viewing it; turning off viewing turns off its actions.')}
            </Txt>
            {Object.entries(GROUPS).map(([group, items]) => (
              <Card key={group} style={styles.group}>
                <Txt variant="label" weight="semibold" faint={0.7}>
                  {t(group)}
                </Txt>
                {items.map((item) => {
                  const on = form.values.permissions.includes(item.value);
                  return (
                    <Pressable
                      key={item.value}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={t(item.label)}
                      onPress={() => toggle(item.value, !on)}
                      style={styles.permissionRow}>
                      <Txt style={styles.permissionLabel}>{t(item.label)}</Txt>
                      <Switch value={on} onValueChange={(next) => toggle(item.value, next)} trackColor={{ true: theme.accent }} thumbColor="#FFFFFF" />
                    </Pressable>
                  );
                })}
              </Card>
            ))}
          </View>
        ) : null}
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photoButtons: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  permissions: { gap: 10, marginTop: 6 },
  group: { gap: 4 },
  permissionRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 12 },
  permissionLabel: { flex: 1 },
});
