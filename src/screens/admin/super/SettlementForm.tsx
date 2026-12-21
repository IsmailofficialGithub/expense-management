// Record a repayment on behalf of two people: pick the group, then who paid and who received, by name.
import React, { useEffect, useState } from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { Button, Checkbox, Chip, Dialog, HelperText, Portal, Searchbar, Text, TextInput, useTheme } from 'react-native-paper';
import UserAvatar from '../../../components/UserAvatar';
import type { DebtMember, GroupDebts } from '../../../components/DebtsView';
import { adminApi } from './adminApi';

const money = (n: number) => `₹${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export type SettlementPreset = { groupId: string; from?: string; to?: string; amount?: number };
type Group = { id: string; name: string; outstanding: number };
type Person = DebtMember & { email?: string };

function PeoplePicker({ title, people, value, exclude, onChange }: {
  title: string; people: Person[]; value: string; exclude: string; onChange: (id: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ marginTop: 12 }}>
      <Text variant="labelLarge" style={{ marginBottom: 6 }}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {people.filter((p) => p.user_id !== exclude).map((p) => {
          const selected = p.user_id === value;
          return (
            <TouchableOpacity key={p.user_id} onPress={() => onChange(selected ? '' : p.user_id)}
              accessibilityRole="radio" accessibilityState={{ checked: selected }}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12, borderWidth: 2, flexGrow: 1, flexBasis: 220,
                borderColor: selected ? theme.colors.primary : theme.colors.outlineVariant,
                backgroundColor: selected ? theme.colors.primaryContainer : undefined,
              }}>
              <UserAvatar user={p} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="titleSmall" numberOfLines={1}>{p.full_name}</Text>
                {!!p.email && <Text variant="bodySmall" numberOfLines={1} style={{ opacity: 0.7 }}>{p.email}</Text>}
                <Text variant="labelSmall">
                  {p.balance < 0 ? `owes ${money(p.balance)}` : p.balance > 0 ? `gets ${money(p.balance)}` : 'settled up'}
                  {p.status === 'active' ? '' : p.status === 'pending' ? ' · invited' : ' · left group'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function SettlementForm({ preset, onDismiss, onSaved }: { preset?: SettlementPreset; onDismiss: () => void; onSaved: () => void }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [q, setQ] = useState('');
  const [groupId, setGroupId] = useState(preset?.groupId ?? '');
  const [data, setData] = useState<{ people: Person[]; debts: GroupDebts['debts'] } | null>(null);
  const [from, setFrom] = useState(preset?.from ?? '');
  const [to, setTo] = useState(preset?.to ?? '');
  const [amount, setAmount] = useState(preset?.amount ? String(preset.amount) : '');
  const [notes, setNotes] = useState('');
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { adminApi.get('/admin/debts').then(setGroups).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    setData(null);
    if (!groupId) return;
    let stale = false; // a slow answer for the previous group must not replace this one
    Promise.all([
      adminApi.get<GroupDebts>('/admin/debts', { group_id: groupId }),
      adminApi.get('/admin/members', { group_id: groupId, limit: 200 }),
    ]).then(([d, m]) => {
      if (stale) return;
      const emails = new Map<string, string>(m.rows.map((r: any) => [r.user_id, r.user_email]));
      setData({ debts: d.debts, people: d.members.map((p) => ({ ...p, email: emails.get(p.user_id) })) });
    }).catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [groupId]);

  const pickGroup = (id: string) => { setGroupId(id); setFrom(''); setTo(''); setAmount(''); setError(''); };
  const pick = (f: string, t: string) => {
    setFrom(f);
    setTo(t);
    const d = data?.debts.find((x) => x.from === f && x.to === t);
    setAmount(d ? String(d.amount) : '');
  };

  // Two people can share a name: add the email so they can be told apart.
  const name = (id: string) => {
    const p = data?.people.find((x) => x.user_id === id);
    if (!p) return '';
    const shared = data!.people.some((x) => x.user_id !== id && x.full_name === p.full_name);
    return shared && p.email ? `${p.full_name} (${p.email})` : p.full_name;
  };
  const value = Number(amount);
  const valid = !!data && !!from && !!to && from !== to && Number.isFinite(value) && value >= 0.01;
  const owed = data?.debts.find((d) => d.from === from && d.to === to)?.amount ?? 0;

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi.post(`/admin/settlements${notify ? '?notify=true' : ''}`,
        { group_id: groupId, from_user: from, to_user: to, amount: value, notes: notes.trim() || null });
      onSaved();
      onDismiss();
    } catch (e: any) { setError(e?.message ?? 'Failed'); } finally { setBusy(false); }
  };

  const shownGroups = (groups ?? []).filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Portal>
      <Dialog visible dismissable={!busy} onDismiss={onDismiss} style={{ maxWidth: 640, alignSelf: 'center', width: '95%' }}>
        <Dialog.Title>Settle for users</Dialog.Title>
        <Dialog.ScrollArea style={{ maxHeight: 520 }}>
          <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
            <Text variant="labelLarge" style={{ marginBottom: 6 }}>Group</Text>
            {(groups?.length ?? 0) > 8 && <Searchbar placeholder="Search groups" value={q} onChangeText={setQ} style={{ marginBottom: 8 }} />}
            {!groups && !error && <Text>Loading…</Text>}
            {groups && !shownGroups.length && <Text>No group with expenses found.</Text>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {shownGroups.map((g) => (
                <Chip key={g.id} selected={g.id === groupId} onPress={() => pickGroup(g.id)}>
                  {g.name} · {g.outstanding ? `${money(g.outstanding)} open` : 'settled'}
                </Chip>
              ))}
            </View>

            {!!groupId && !data && !error && <Text style={{ marginTop: 12 }}>Loading people…</Text>}
            {data && (
              <>
                {!!data.debts.length && (
                  <View style={{ marginTop: 12 }}>
                    <Text variant="labelLarge" style={{ marginBottom: 6 }}>Open debts (tap to fill in)</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {data.debts.map((d) => (
                        <Chip key={`${d.from}|${d.to}`} icon="account-arrow-right" selected={d.from === from && d.to === to} showSelectedCheck={false}
                          onPress={() => pick(d.from, d.to)}>
                          {name(d.from)} → {name(d.to)} · {money(d.amount)}
                        </Chip>
                      ))}
                    </View>
                  </View>
                )}
                <PeoplePicker title="Who paid?" people={data.people} value={from} exclude={to} onChange={(id) => pick(id, to)} />
                <PeoplePicker title="Who received it?" people={data.people} value={to} exclude={from} onChange={(id) => pick(from, id)} />
                <TextInput label="Amount (₹)" mode="outlined" dense keyboardType="decimal-pad" value={amount} onChangeText={setAmount} style={{ marginTop: 12 }} />
                <TextInput label="Notes (optional)" mode="outlined" dense value={notes} onChangeText={setNotes} style={{ marginTop: 8 }} />
                <Checkbox.Item label="Notify everyone in the group" status={notify ? 'checked' : 'unchecked'} onPress={() => setNotify(!notify)} />
                {valid && (
                  <Text variant="titleSmall">
                    {name(from)} paid {name(to)} {money(value)}
                    {value > owed + 0.005 ? ` (${money(value - owed)} more than ${name(from)} owes)` : value < owed - 0.005 ? ` (${money(owed - value)} still open)` : ' (settles this debt)'}
                  </Text>
                )}
              </>
            )}
            {!!error && <HelperText type="error">{error}</HelperText>}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>Cancel</Button>
          <Button mode="contained" loading={busy} disabled={busy || !valid} onPress={submit}>Record settlement</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
