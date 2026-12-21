// Form controls for the admin panel: people and groups are searched and picked by name, never by ID.
import React, { useEffect, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Button, Chip, HelperText, Searchbar, Text, useTheme } from 'react-native-paper';
import UserAvatar from '../../../components/UserAvatar';
import { adminApi } from './adminApi';

export const money = (v: unknown) => `₹${Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export type Picked = { id: string; name: string; detail?: string; avatar_url?: string | null };
const toPicked = {
  users: (r: any): Picked => ({ id: r.id, name: r.full_name || r.email, detail: r.email, avatar_url: r.avatar_url }),
  groups: (r: any): Picked => ({ id: r.id, name: r.name, detail: `${r.member_count} members · by ${r.creator_name ?? 'unknown'}` }),
};

export function PersonCard({ person, selected, note, onPress }: { person: Picked; selected?: boolean; note?: string; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <TouchableOpacity onPress={onPress} disabled={!onPress} accessibilityRole="radio" accessibilityState={{ checked: !!selected }}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 12, borderWidth: 2, flexGrow: 1, flexBasis: 220,
        borderColor: selected ? theme.colors.primary : theme.colors.outlineVariant,
        backgroundColor: selected ? theme.colors.primaryContainer : undefined,
      }}>
      <UserAvatar user={{ full_name: person.name, avatar_url: person.avatar_url }} size={36} />
      <View style={{ flex: 1 }}>
        <Text variant="titleSmall" numberOfLines={1}>{person.name}</Text>
        {!!person.detail && <Text variant="bodySmall" numberOfLines={1} style={{ opacity: 0.7 }}>{person.detail}</Text>}
        {!!note && <Text variant="labelSmall">{note}</Text>}
      </View>
    </TouchableOpacity>
  );
}

// Search box + matches; once picked, shows the choice with a Change button.
export function RecordPicker({ kind, label, value, onChange }: {
  kind: 'users' | 'groups'; label: string; value: Picked | null; onChange: (v: Picked | null) => void;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ rows: Picked[]; total: number } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (value) return;
    let stale = false;
    const t = setTimeout(() => {
      adminApi.get(`/admin/${kind}`, { q: q.trim(), limit: 6 })
        .then((r) => { if (!stale) { setFound({ rows: r.rows.map(toPicked[kind]), total: r.total }); setError(''); } })
        .catch((e) => { if (!stale) setError(e.message); });
    }, q ? 250 : 0);
    return () => { stale = true; clearTimeout(t); };
  }, [kind, q, !value]);
  return (
    <View style={{ marginVertical: 6 }}>
      <Text variant="labelLarge" style={{ marginBottom: 6 }}>{label}</Text>
      {value ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <PersonCard person={value} selected />
          <Button compact onPress={() => { setQ(''); onChange(null); }}>Change</Button>
        </View>
      ) : (
        <>
          <Searchbar placeholder={kind === 'users' ? 'Search name, email or phone' : 'Search groups'} value={q} onChangeText={setQ} style={{ marginBottom: 8 }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {found?.rows.map((p) => <PersonCard key={p.id} person={p} onPress={() => onChange(p)} />)}
          </View>
          {found && !found.rows.length && <Text>Nothing found.</Text>}
          {found && found.total > found.rows.length && <HelperText type="info">{found.total - found.rows.length} more: type to search</HelperText>}
          {!!error && <HelperText type="error">{error}</HelperText>}
        </>
      )}
    </View>
  );
}

export function ChoiceChips({ label, options, value, onChange }: {
  label: string; options: { value: string; label: string; icon?: string }[]; value: string; onChange: (v: string) => void;
}) {
  return (
    <View style={{ marginVertical: 6 }}>
      <Text variant="labelLarge" style={{ marginBottom: 6 }}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => (
          <Chip key={o.value} icon={value === o.value ? undefined : o.icon} selected={value === o.value} onPress={() => onChange(o.value)}>{o.label}</Chip>
        ))}
      </View>
    </View>
  );
}

// The admin panel only runs on the web, so the browser's own date picker does the job.
export function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const theme = useTheme();
  return (
    <View style={{ marginVertical: 6 }}>
      <Text variant="labelLarge" style={{ marginBottom: 6 }}>{label}</Text>
      {React.createElement('input', {
        type: 'date', value, 'aria-label': label, onChange: (e: any) => onChange(e.target.value),
        style: { font: 'inherit', fontFamily: 'sans-serif', fontSize: 16, padding: 10, borderRadius: 4, border: `1px solid ${theme.colors.outline}`, background: 'transparent', color: theme.colors.onSurface },
      })}
    </View>
  );
}
