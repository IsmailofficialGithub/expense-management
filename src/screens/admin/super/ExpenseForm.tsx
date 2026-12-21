// Add or edit an expense for any group: who paid and who shares it are picked by name.
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Checkbox, Dialog, HelperText, Portal, Text, TextInput } from 'react-native-paper';
import { adminApi } from './adminApi';
import { ChoiceChips, DateInput, PersonCard, RecordPicker, money, type Picked } from './pickers';

type Member = Picked & { status: string };
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

// Split to the cent; the first people carry the leftover cents so the shares always add up.
function equalShares(total: number, ids: string[]): Record<string, number> {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / ids.length);
  const extra = cents - base * ids.length;
  return Object.fromEntries(ids.map((id, i) => [id, (base + (i < extra ? 1 : 0)) / 100]));
}

export default function ExpenseForm({ row, onDismiss, onSaved }: { row?: any; onDismiss: () => void; onSaved: () => void }) {
  const [group, setGroup] = useState<Picked | null>(row ? { id: row.group_id, name: row.group_name } : null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [description, setDescription] = useState<string>(row?.description ?? '');
  const [amount, setAmount] = useState(row ? String(row.amount) : '');
  const [date, setDate] = useState<string>(row?.day ?? today());
  const [category, setCategory] = useState<string>(row?.category_id ?? '');
  const [payer, setPayer] = useState<string>(row?.paid_by ?? '');
  const [notes, setNotes] = useState<string>(row?.notes ?? '');
  const [mode, setMode] = useState(!row || row.split_type === 'equal' ? 'equal' : 'unequal');
  const [sharing, setSharing] = useState<string[]>([]);
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [splitTouched, setSplitTouched] = useState(!row);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { adminApi.get('/admin/categories', { limit: 200 }).then((r) => setCategories([...r.rows].reverse())).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    setMembers(null);
    if (!group) return;
    let stale = false;
    Promise.all([
      adminApi.get('/admin/members', { group_id: group.id, limit: 200 }),
      row ? adminApi.get('/admin/splits', { expense_id: row.id, limit: 200 }) : { rows: [] },
    ]).then(([m, s]) => {
      if (stale) return;
      const has = new Set(s.rows.map((x: any) => x.user_id));
      // Former members only show on an old expense they already share or paid.
      const list: Member[] = m.rows.filter((x: any) => x.status !== 'left' || has.has(x.user_id) || x.user_id === row?.paid_by)
        .map((x: any) => ({ id: x.user_id, name: x.user_name, detail: x.user_email, avatar_url: x.user_avatar, status: x.status }));
      setMembers(list);
      setSharing(row ? list.filter((x) => has.has(x.id)).map((x) => x.id) : list.filter((x) => x.status === 'active').map((x) => x.id));
      setCustom(Object.fromEntries(s.rows.map((x: any) => [x.user_id, String(x.amount)])));
    }).catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [group?.id]);

  const total = Number(amount);
  const amountOk = amount.trim() !== '' && Number.isFinite(total) && total > 0;
  const shares = mode === 'equal'
    ? (sharing.length && amountOk ? equalShares(total, sharing) : {})
    : Object.fromEntries((members ?? []).map((m) => [m.id, Number(custom[m.id] || 0)] as const).filter(([, v]) => v !== 0));
  const sum = Object.values(shares).reduce((t, v) => t + v, 0);
  const splitError = mode === 'equal'
    ? (sharing.length ? '' : 'Pick at least one person to share it')
    : Object.values(shares).some((v) => !Number.isFinite(v) || v < 0) ? 'Shares must be positive numbers'
      : Math.abs(sum - total) > 0.005 ? `Shares add up to ${money(sum)}, but the expense is ${money(total)}` : '';
  const problem = !group ? 'Pick a group' : !members ? 'Loading people…' : !description.trim() ? 'Enter a description' : !amountOk ? 'Enter an amount'
    : !date ? 'Pick a date' : !payer ? 'Pick who paid' : splitError;

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const all: Record<string, unknown> = {
        description: description.trim(), amount: total, date, category_id: category || null, paid_by: payer, notes: notes.trim() || null,
      };
      const splitBody = { split_type: mode, splits: Object.entries(shares).map(([user_id, v]) => ({ user_id, amount: v })) };
      const n = notify ? '?notify=true' : '';
      if (row) {
        const before: Record<string, unknown> = { description: row.description, amount: Number(row.amount), date: row.day, category_id: row.category_id, paid_by: row.paid_by, notes: row.notes || null };
        const changed = Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== before[k]));
        // Rewriting the shares clears their "settled" marks, so only do it when they really change.
        const body = { ...changed, ...(splitTouched || 'amount' in changed ? splitBody : {}) };
        if (Object.keys(body).length) await adminApi.patch(`/admin/expenses/${row.id}${n}`, body);
      } else await adminApi.post(`/admin/expenses${n}`, { group_id: group!.id, ...all, ...splitBody });
      onSaved();
      onDismiss();
    } catch (e: any) { setError(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };

  const badge = (m: Member) => (m.status === 'pending' ? 'invited' : m.status === 'left' ? 'left group' : '');
  const toggle = (id: string) => { setSplitTouched(true); setSharing((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); };
  return (
    <Portal>
      <Dialog visible dismissable={!busy} onDismiss={onDismiss} style={{ maxWidth: 640, alignSelf: 'center', width: '95%' }}>
        <Dialog.Title>{row ? 'Edit expense' : 'New expense'}</Dialog.Title>
        <Dialog.ScrollArea style={{ maxHeight: 520 }}>
          <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
            {row
              ? <Text variant="labelLarge" style={{ marginBottom: 6 }}>Group: {row.group_name}</Text>
              : <RecordPicker kind="groups" label="Group" value={group} onChange={(g) => { setGroup(g); setPayer(''); setError(''); }} />}
            <TextInput label="Description" accessibilityLabel="Description" mode="outlined" dense value={description} onChangeText={setDescription} style={{ marginVertical: 4 }} />
            <TextInput label="Amount (₹)" accessibilityLabel="Amount" mode="outlined" dense keyboardType="decimal-pad" value={amount} onChangeText={setAmount} style={{ marginVertical: 4 }} />
            <DateInput label="Date" value={date} onChange={setDate} />
            <ChoiceChips label="Category" value={category} onChange={(v) => setCategory(v === category ? '' : v)}
              options={categories.map((c) => ({ value: c.id, label: c.name, icon: c.icon }))} />
            {group && !members && !error && <Text>Loading people…</Text>}
            {members && (
              <>
                <Text variant="labelLarge" style={{ marginTop: 8, marginBottom: 6 }}>Who paid?</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {members.filter((m) => m.status === 'active' || m.id === row?.paid_by).map((m) => (
                    <PersonCard key={m.id} person={m} note={badge(m)} selected={payer === m.id} onPress={() => setPayer(m.id)} />
                  ))}
                </View>
                {!members.length && <Text>This group has no members yet. Add them in Groups first.</Text>}
                <ChoiceChips label="Split" value={mode} options={[{ value: 'equal', label: 'Equally' }, { value: 'unequal', label: 'Custom amounts' }]}
                  onChange={(v) => {
                    if (v === mode) return;
                    if (v === 'unequal') setCustom(Object.fromEntries(Object.entries(shares).map(([k, x]) => [k, String(x)])));
                    else setSharing(Object.keys(shares));
                    setSplitTouched(true);
                    setMode(v);
                  }} />
                {members.map((m) => (mode === 'equal' ? (
                  <Checkbox.Item key={m.id} label={`${m.name} (${m.detail})${badge(m) ? ` · ${badge(m)}` : ''}${shares[m.id] !== undefined ? ` · ${money(shares[m.id])}` : ''}`}
                    status={sharing.includes(m.id) ? 'checked' : 'unchecked'} onPress={() => toggle(m.id)} />
                ) : (
                  <TextInput key={m.id} label={`${m.name} (${m.detail})${badge(m) ? ` · ${badge(m)}` : ''}`} accessibilityLabel={`Share of ${m.detail}`} mode="outlined" dense
                    keyboardType="decimal-pad" value={custom[m.id] ?? ''} style={{ marginVertical: 4 }}
                    onChangeText={(t) => { setSplitTouched(true); setCustom((c) => ({ ...c, [m.id]: t })); }} />
                )))}
              </>
            )}
            <TextInput label="Notes (optional)" accessibilityLabel="Notes" mode="outlined" dense value={notes} onChangeText={setNotes} style={{ marginVertical: 4 }} />
            <Checkbox.Item label="Notify everyone in the group" status={notify ? 'checked' : 'unchecked'} onPress={() => setNotify(!notify)} />
          </ScrollView>
        </Dialog.ScrollArea>
        {!!(error || problem) && <HelperText type={error ? 'error' : 'info'} style={{ paddingHorizontal: 24 }}>{error || problem}</HelperText>}
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>Cancel</Button>
          <Button mode="contained" loading={busy} disabled={busy || !!problem} onPress={submit}>{row ? 'Save' : 'Add expense'}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
