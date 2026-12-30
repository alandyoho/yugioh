import React, { useState } from 'react';
import { ScrollView, View, Text, TextInput, TouchableOpacity, Switch, StyleSheet } from 'react-native';
import { colors, radius, switchColors } from '../ui/theme';

// The deck builder's search filters. `filters` is a plain object of the server's filter names
// (see the server's cardSearch.js); numbers are kept as typed and checked by the server.
export const EMPTY_FILTERS = { kind: null, attribute: null, race: null, archetype: null, minLevel: '', maxLevel: '', minAtk: '', maxAtk: '', minDef: '', maxDef: '', hideForbidden: false };

// How many filters are set; "hide Forbidden" counts too.
export const activeFilterCount = (f) => Object.entries(f || {}).filter(([k, v]) => (k === 'hideForbidden' ? v === true : v !== null && v !== '')).length;

// Each Attribute's own colour, light enough for the chip's dark words.
const ATTRIBUTE_COLORS = { DARK: '#B98AE6', LIGHT: '#E8C547', EARTH: '#C99B6D', WATER: '#5FAEF0', FIRE: '#FF6B5E', WIND: '#5CCB8A', DIVINE: colors.warning };

const Chip = ({ label, selected, onPress, color }) => (
  <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label}
    style={[styles.chip, selected && { backgroundColor: color || ACCENT, borderColor: color || ACCENT }]}>
    <Text style={[styles.chipText, selected && { color: colors.onAccent }]}>{label}</Text>
  </TouchableOpacity>
);

const Range = ({ label, min, max, onMin, onMax }) => (
  <View style={styles.rangeRow}>
    <Text style={styles.rangeLabel}>{label}</Text>
    <TextInput keyboardAppearance="dark" placeholderTextColor={colors.textFaint} value={min} onChangeText={onMin} placeholder="from" keyboardType="number-pad" style={styles.rangeInput} accessibilityLabel={`${label} from`} maxLength={4} />
    <Text style={styles.rangeDash}>–</Text>
    <TextInput keyboardAppearance="dark" placeholderTextColor={colors.textFaint} value={max} onChangeText={onMax} placeholder="to" keyboardType="number-pad" style={styles.rangeInput} accessibilityLabel={`${label} to`} maxLength={4} />
  </View>
);

// type: 'monsters', 'spells' or 'traps'. options: { attributes, races, archetypes } from the server.
export default function SearchFilters({ type, options, filters, onChange }) {
  const [archetypeText, setArchetypeText] = useState('');
  const set = (patch) => onChange({ ...filters, ...patch });
  const toggle = (key, value) => set({ [key]: filters[key] === value ? null : value });
  const monsters = type === 'monsters';
  const opts = { attributes: [], races: [], archetypes: [], kinds: [], ...(options || {}) };
  const typed = archetypeText.trim().toLowerCase();
  const archetypeMatches = typed ? opts.archetypes.filter((a) => a.toLowerCase().includes(typed)).slice(0, 12) : [];

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
      {monsters && opts.kinds.length > 1 && (
        <>
          <Text style={styles.heading}>Card type</Text>
          <View style={styles.wrap}>
            {opts.kinds.map((k) => <Chip key={k} label={k} selected={filters.kind === k} onPress={() => toggle('kind', k)} />)}
          </View>
        </>
      )}
      {monsters && (
        <>
          <Text style={styles.heading}>Attribute</Text>
          <View style={styles.wrap}>
            {opts.attributes.map((a) => <Chip key={a} label={a} color={ATTRIBUTE_COLORS[a]} selected={filters.attribute === a} onPress={() => toggle('attribute', a)} />)}
          </View>
        </>
      )}
      <Text style={styles.heading}>{monsters ? 'Monster type' : 'Card type'}</Text>
      <View style={styles.wrap}>
        {opts.races.map((r) => <Chip key={r} label={r} selected={filters.race === r} onPress={() => toggle('race', r)} />)}
      </View>
      {monsters && (
        <>
          <Text style={styles.heading}>Stats</Text>
          <Range label="Level / Rank" min={filters.minLevel} max={filters.maxLevel} onMin={(v) => set({ minLevel: v })} onMax={(v) => set({ maxLevel: v })} />
          <Range label="ATK" min={filters.minAtk} max={filters.maxAtk} onMin={(v) => set({ minAtk: v })} onMax={(v) => set({ maxAtk: v })} />
          <Range label="DEF" min={filters.minDef} max={filters.maxDef} onMin={(v) => set({ minDef: v })} onMax={(v) => set({ maxDef: v })} />
        </>
      )}
      <Text style={styles.heading}>Archetype</Text>
      {filters.archetype ? (
        <View style={styles.wrap}>
          <Chip label={`${filters.archetype}  ✕`} selected onPress={() => set({ archetype: null })} />
        </View>
      ) : (
        <>
          <TextInput keyboardAppearance="dark" placeholderTextColor={colors.textFaint} value={archetypeText} onChangeText={setArchetypeText} placeholder="Type to find one (HERO, Blackwing…)" style={styles.archetypeInput}
            autoCorrect={false} autoCapitalize="none" accessibilityLabel="Find an archetype" />
          <View style={styles.wrap}>
            {archetypeMatches.map((a) => <Chip key={a} label={a} selected={false} onPress={() => { set({ archetype: a }); setArchetypeText(''); }} />)}
          </View>
        </>
      )}
      <View style={styles.switchRow}>
        <Text style={styles.rangeLabel}>Hide Forbidden cards</Text>
        <Switch {...switchColors} value={filters.hideForbidden} onValueChange={(v) => set({ hideForbidden: v })} accessibilityLabel="Hide Forbidden cards" />
      </View>
      {activeFilterCount(filters) > 0 && (
        <TouchableOpacity onPress={() => onChange(EMPTY_FILTERS)} style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear filters">
          <Text style={styles.clearText}>Clear filters</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const ACCENT = colors.accent;
const styles = StyleSheet.create({
  heading: { fontWeight: '800', fontSize: 15, color: colors.text, marginTop: 14, marginBottom: 6, marginHorizontal: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.control, borderWidth: 1, borderColor: colors.border, margin: 4, backgroundColor: colors.surfaceAlt },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  rangeRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, marginVertical: 4 },
  rangeLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  rangeInput: { width: 70, height: 34, borderWidth: 1, borderColor: colors.border, borderRadius: radius.control, paddingHorizontal: 8, textAlign: 'center', color: colors.text, backgroundColor: colors.surfaceAlt },
  rangeDash: { marginHorizontal: 8, color: colors.textMuted },
  archetypeInput: { height: 36, borderWidth: 1, borderColor: colors.border, borderRadius: radius.control, paddingHorizontal: 10, marginHorizontal: 12, marginBottom: 4, color: colors.text, backgroundColor: colors.surfaceAlt },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, marginTop: 16 },
  clear: { alignSelf: 'center', marginTop: 18, minHeight: 36, justifyContent: 'center', paddingHorizontal: 18, borderRadius: radius.control, borderWidth: 1.5, borderColor: ACCENT },
  clearText: { color: ACCENT, fontWeight: '700' },
});
