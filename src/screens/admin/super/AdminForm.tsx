import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Checkbox, Dialog, HelperText, Portal, Switch, Text, TextInput } from 'react-native-paper';
import { ChoiceChips, RecordPicker, type Picked } from './pickers';

export type Field = {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'bool' | 'choice' | 'user' | 'group';
  options?: { value: string; label: string }[]; // choice
  nameKey?: string; // user / group: the row's column holding the current name
  default?: unknown; // on create
  required?: boolean;
  createOnly?: boolean; // hidden on edit
  editOnly?: boolean; // hidden on create
};

const isPicker = (f: Field) => f.type === 'user' || f.type === 'group';
const idOf = (f: Field, v: any) => (isPicker(f) ? (v as Picked | null)?.id ?? null : v);

export default function AdminForm({ title, fields: all, initial, canNotify = true, onSubmit, onDismiss }: {
  title: string;
  fields: Field[];
  initial?: Record<string, any>;
  canNotify?: boolean;
  onSubmit: (values: Record<string, unknown>, notify: boolean) => Promise<void>;
  onDismiss: () => void;
}) {
  const fields = all.filter((f) => (initial ? !f.createOnly : !f.editOnly));
  const start = (f: Field) => {
    const v = initial ? initial[f.key] : f.default;
    if (isPicker(f)) return v ? { id: v, name: initial?.[f.nameKey ?? ''] ?? 'Unknown' } : null;
    if (f.type === 'bool') return !!v;
    return v === null || v === undefined ? '' : String(v);
  };
  const [first] = useState<Record<string, any>>(() => Object.fromEntries(fields.map((f) => [f.key, start(f)])));
  const [values, setValues] = useState(first);
  const [notify, setNotify] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key: string) => (v: any) => setValues((x) => ({ ...x, [key]: v }));

  const submit = async () => {
    setError('');
    const missing = fields.filter((f) => f.required && (idOf(f, values[f.key]) === null || String(idOf(f, values[f.key])).trim() === ''));
    if (missing.length) return setError(`Please fill in: ${missing.map((f) => f.label).join(', ')}`);
    const bad = fields.find((f) => f.type === 'number' && values[f.key] !== '' && !Number.isFinite(Number(values[f.key])));
    if (bad) return setError(`${bad.label} must be a number`);
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      const v = idOf(f, values[f.key]);
      if (initial && v === idOf(f, first[f.key])) continue; // only send changed fields on edit
      const value = v === '' ? null : f.type === 'number' ? Number(v) : v;
      if (!initial && value === null) continue;
      out[f.key] = value;
    }
    if (initial && !Object.keys(out).length) return onDismiss();
    setBusy(true);
    try {
      await onSubmit(out, notify);
      onDismiss();
    } catch (e: any) {
      const bits = Array.isArray(e?.details) ? e.details.map((d: any) => `${fields.find((f) => f.key === d.path?.[0])?.label ?? d.path?.join('.')}: ${d.message}`) : [];
      setError([e?.message ?? 'Failed', ...bits].join(' · '));
    } finally {
      setBusy(false);
    }
  };

  const input = (f: Field) => {
    const v = values[f.key];
    if (f.type === 'user' || f.type === 'group') {
      return <RecordPicker key={f.key} kind={f.type === 'user' ? 'users' : 'groups'} label={f.label} value={v} onChange={set(f.key)} />;
    }
    if (f.type === 'choice') return <ChoiceChips key={f.key} label={f.label} options={f.options ?? []} value={v} onChange={set(f.key)} />;
    if (f.type === 'bool') {
      return (
        <View key={f.key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
          <Text variant="bodyLarge" style={{ flex: 1 }}>{f.label}</Text>
          <Switch value={v} onValueChange={set(f.key)} accessibilityLabel={f.label} />
        </View>
      );
    }
    return (
      <TextInput key={f.key} label={f.label} mode="outlined" dense value={v} style={{ marginVertical: 4 }} accessibilityLabel={f.label}
        keyboardType={f.type === 'number' ? 'decimal-pad' : undefined} multiline={v.length > 60} onChangeText={set(f.key)} />
    );
  };

  return (
    <Portal>
      <Dialog visible dismissable={!busy} onDismiss={onDismiss} style={{ maxWidth: 640, alignSelf: 'center', width: '95%' }}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.ScrollArea style={{ maxHeight: 520 }}>
          <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
            {fields.map(input)}
            {canNotify && <Checkbox.Item label="Notify affected users" status={notify ? 'checked' : 'unchecked'} onPress={() => setNotify(!notify)} />}
          </ScrollView>
        </Dialog.ScrollArea>
        {!!error && <HelperText type="error" style={{ paddingHorizontal: 24 }}>{error}</HelperText>}
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>Cancel</Button>
          <Button mode="contained" loading={busy} disabled={busy} onPress={submit}>Save</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
