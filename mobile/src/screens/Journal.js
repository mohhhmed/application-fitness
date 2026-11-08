import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { actOf, history, loadActivities, searchLogs } from '../api';
import { RESSENTI, dayLabel, summary } from '../utils';
import { C, Chip, ICON, IconBox, Screen } from '../ui';

// ── Noms des mois pour le picker ────────────────────────────────────────────
const MOIS_NOM = [
  'Janvier','Février','Mars','Avril','Mai','Juin',
  'Juillet','Août','Septembre','Octobre','Novembre','Décembre',
];
const JOURS_COURT = ['Di','Lu','Ma','Me','Je','Ve','Sa'];

// ── Calendrier de sélection de période ──────────────────────────────────────
// Permet de choisir un mois entier ou un jour précis dans ce mois.
function FilterPicker({ visible, onApply, onClose, onClear }) {
  const today = new Date();
  const [viewing, setViewing] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selectedDay, setSelectedDay] = useState(null); // null = mois entier, 1-31 = jour précis

  const { year, month } = viewing;
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prevMonth = () => setViewing(v => {
    const d = new Date(v.year, v.month - 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const nextMonth = () => setViewing(v => {
    const d = new Date(v.year, v.month + 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const apply = () => {
    onApply({ year, month: month + 1, day: selectedDay ?? null });
    onClose();
  };

  const applyMonth = () => {
    setSelectedDay(null);
    onApply({ year, month: month + 1, day: null });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={fp.overlay} onPress={onClose}>
        <Pressable style={fp.card} onPress={() => {}}>
          {/* Sélecteur de mois */}
          <View style={fp.nav}>
            <Pressable onPress={prevMonth} hitSlop={10}><Icon name="chevron-left" size={24} color={C.ink} /></Pressable>
            <Text style={fp.monthTitle}>{MOIS_NOM[month]} {year}</Text>
            <Pressable onPress={nextMonth} hitSlop={10}><Icon name="chevron-right" size={24} color={C.ink} /></Pressable>
          </View>

          {/* Bouton "Tout le mois" */}
          <Pressable style={[fp.monthBtn, !selectedDay && fp.monthBtnOn]} onPress={() => setSelectedDay(null)}>
            <Text style={[fp.monthBtnTxt, !selectedDay && fp.monthBtnTxtOn]}>
              {selectedDay ? `Tout ${MOIS_NOM[month]}` : `✓ Tout ${MOIS_NOM[month]}`}
            </Text>
          </Pressable>

          {/* Grille des jours */}
          <View style={fp.weekRow}>
            {JOURS_COURT.map(j => <Text key={j} style={fp.weekDay}>{j}</Text>)}
          </View>
          <View style={fp.grid}>
            {cells.map((d, i) => {
              if (!d) return <View key={`e${i}`} style={fp.cell} />;
              const isFuture = new Date(year, month, d) > today;
              const isSel = d === selectedDay;
              return (
                <Pressable
                  key={d}
                  style={[fp.cell, isSel && fp.cellSel, isFuture && fp.cellDis]}
                  onPress={() => { if (!isFuture) setSelectedDay(d === selectedDay ? null : d); }}
                >
                  <Text style={[fp.cellTxt, isSel && fp.cellTxtSel, isFuture && { color: C.line }]}>{d}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Actions */}
          <View style={fp.actions}>
            <Pressable style={fp.btnClear} onPress={() => { onClear(); onClose(); }}>
              <Text style={fp.btnClearTxt}>Tout afficher</Text>
            </Pressable>
            <Pressable style={fp.btnApply} onPress={apply}>
              <Text style={fp.btnApplyTxt}>Appliquer</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Barre de navigation ──────────────────────────────────────────────────────
const TABS = [['Accueil', 'home-outline'], ['Activités', 'heart-pulse'], null, ['Objectifs', 'bullseye'], ['Profil', 'account-outline']];

function TabBar({ onAdd, onActivities, onProfile }) {
  const press = { Activités: onActivities, Profil: onProfile };
  return (
    <View style={st.tabs}>
      {TABS.map((t) =>
        t ? (
          <Pressable key={t[0]} style={st.tab} onPress={press[t[0]]}>
            <Icon name={t[1]} size={26} color={t[0] === 'Accueil' ? C.ink : C.mute} />
            <Text style={[st.tabTxt, t[0] === 'Accueil' && { color: C.ink, fontWeight: '700' }]}>{t[0]}</Text>
          </Pressable>
        ) : (
          <Pressable key="add" style={st.add} onPress={onAdd}>
            <Icon name="plus" size={30} color={C.ink} />
          </Pressable>
        )
      )}
    </View>
  );
}

// ── Écran principal ──────────────────────────────────────────────────────────
export default function Journal({ nav }) {
  const [activities, setActivities] = useState([]);
  const [actFilter, setActFilter] = useState(null); // null = Toutes les activités
  const [dateFilter, setDateFilter] = useState(null); // null = toutes dates, ou { year, month, day }
  const [logs, setLogs] = useState(null);
  const [err, setErr] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [searchTxt, setSearchTxt] = useState('');
  const [searchMode, setSearchMode] = useState(false);
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching] = useState(false);

  // Charge les activités et l'historique à chaque focus ou changement de filtre
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setLogs(null);
      setErr('');
      loadActivities()
        .then((list) => {
          if (!alive) return;
          setActivities(list);
          return history(actFilter?._id, dateFilter ?? {});
        })
        .then((res) => { if (alive && res) setLogs(res); })
        .catch((e) => { if (alive) setErr(e.message); });
      return () => { alive = false; };
    }, [actFilter, dateFilter])
  );

  const chooseAct = (a) => { setActFilter(a); setLogs(null); setErr(''); };

  // Recherche
  const runSearch = (txt) => {
    const q = txt.trim();
    if (!q) { setSearchResults(null); setSearching(false); return; }
    setSearching(true);
    searchLogs(q)
      .then(setSearchResults)
      .catch(() => setSearchResults([]))
      .finally(() => setSearching(false));
  };

  const toggleSearch = () => {
    if (searchMode) {
      setSearchMode(false);
      setSearchTxt('');
      setSearchResults(null);
    } else {
      setSearchMode(true);
    }
  };

  // Libellé du filtre de date actif
  const dateLabel = dateFilter
    ? dateFilter.day
      ? `${String(dateFilter.day).padStart(2,'0')}/${String(dateFilter.month).padStart(2,'0')}/${dateFilter.year}`
      : `${MOIS_NOM[dateFilter.month - 1]} ${dateFilter.year}`
    : null;

  // Données à afficher (recherche OU historique filtré)
  const displayLogs = searchMode && searchResults != null ? searchResults : (logs || []);

  const groups = [];
  displayLogs.forEach((l) => {
    const d = new Date(l.date);
    const last = groups[groups.length - 1];
    if (last && last.k === d.toDateString()) last.items.push(l);
    else groups.push({ k: d.toDateString(), d, items: [l] });
  });

  const isLoading = !searchMode && logs === null && !err;

  return (
    <Screen>
      {/* En-tête */}
      <View style={st.top}>
        <Text style={st.h1}>Journal</Text>
        <View style={st.topRight}>
          <Pressable style={st.actBtn} onPress={() => nav('activities')}>
            <Icon name="lightning-bolt" size={18} color={C.ink} />
            <Text style={st.actBtnTxt}>Activités</Text>
          </Pressable>
          <Pressable style={[st.iconBtn, searchMode && st.iconBtnOn]} onPress={toggleSearch}>
            <Icon name={searchMode ? 'close' : 'magnify'} size={22} color={C.ink} />
          </Pressable>
        </View>
      </View>

      {/* Barre de recherche (dépliable) */}
      {searchMode && (
        <View style={st.searchBar}>
          <Icon name="magnify" size={20} color={C.mute} style={{ marginRight: 8 }} />
          <TextInput
            style={st.searchInput}
            placeholder="Activité ou commentaire…"
            placeholderTextColor={C.mute}
            autoFocus
            value={searchTxt}
            onChangeText={(t) => { setSearchTxt(t); runSearch(t); }}
            returnKeyType="search"
            onSubmitEditing={() => runSearch(searchTxt)}
          />
          {searching && <ActivityIndicator size="small" color={C.mute} />}
        </View>
      )}

      {/* Chips d'activité (masqués en mode recherche) */}
      {!searchMode && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
            {[null, ...activities].map((a) => (
              <Chip key={a?._id ?? 'all'} label={a ? a.name.split(' ')[0] : 'Toutes'} on={a === actFilter} onPress={() => chooseAct(a)} />
            ))}
          </ScrollView>
        </View>
      )}

      {/* Ligne filtre de date (masquée en mode recherche) */}
      {!searchMode && (
        <View style={st.filterRow}>
          <Pressable style={[st.filterBtn, dateLabel && st.filterBtnOn]} onPress={() => setShowFilter(true)}>
            <Icon name="calendar-blank-outline" size={16} color={dateLabel ? C.bg : C.ink} />
            <Text style={[st.filterBtnTxt, dateLabel && { color: C.bg }]}>
              {dateLabel ?? 'Filtrer'}
            </Text>
            {dateLabel && (
              <Pressable onPress={() => setDateFilter(null)} hitSlop={8}>
                <Icon name="close-circle" size={16} color={C.bg} />
              </Pressable>
            )}
          </Pressable>
        </View>
      )}

      {/* Liste des séances */}
      <ScrollView contentContainerStyle={st.list}>
        {isLoading && <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} />}
        {!!err && <Text style={st.empty}>{err}</Text>}
        {!isLoading && !err && displayLogs.length === 0 && (
          <Text style={st.empty}>
            {searchMode ? 'Aucun résultat.' : 'Aucune séance pour le moment.'}
          </Text>
        )}
        {groups.map((g) => (
          <View key={g.k}>
            <Text style={st.day}>{dayLabel(g.d)}</Text>
            <View style={st.card}>
              {g.items.map((l, i) => (
                <Pressable key={l._id} style={[st.item, i > 0 && st.sep]} onPress={() => nav('session', l)}>
                  <IconBox name={ICON[actOf(l).name]} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.name}>{actOf(l).name}</Text>
                    <Text style={st.sub}>{summary(l)}</Text>
                  </View>
                  <Text style={st.feel}>{RESSENTI[l.difficulty - 1]}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>

      <TabBar onAdd={() => nav('new')} onActivities={() => nav('activities')} onProfile={() => nav('profile')} />

      {/* Modal calendrier de filtre */}
      <FilterPicker
        visible={showFilter}
        onApply={(f) => setDateFilter(f)}
        onClose={() => setShowFilter(false)}
        onClear={() => setDateFilter(null)}
      />
    </Screen>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const st = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  h1: { fontSize: 32, fontWeight: '800', color: C.ink },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line },
  actBtnTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  iconBtn: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  iconBtnOn: { backgroundColor: C.ink, borderColor: C.ink },
  searchBar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 24, marginBottom: 8, height: 44, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, backgroundColor: C.bg },
  searchInput: { flex: 1, fontSize: 15, color: C.ink },
  chips: { paddingHorizontal: 24, gap: 8 },
  filterRow: { paddingHorizontal: 24, marginTop: 12, marginBottom: 4 },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: C.line },
  filterBtnOn: { backgroundColor: C.ink, borderColor: C.ink },
  filterBtnTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  list: { paddingHorizontal: 24, paddingBottom: 24, paddingTop: 8 },
  day: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: C.mute, marginTop: 24, marginBottom: 12 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: 22, paddingHorizontal: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  sep: { borderTopWidth: 1, borderTopColor: C.soft },
  name: { fontSize: 16, fontWeight: '700', color: C.ink },
  sub: { fontSize: 13, color: C.mute, marginTop: 2 },
  feel: { fontSize: 14, color: C.mute, marginRight: 4 },
  empty: { textAlign: 'center', color: C.mute, marginTop: 40, fontSize: 15 },
  tabs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', borderTopWidth: 1, borderTopColor: '#D8D9D7', paddingTop: 8, paddingBottom: 12 },
  tab: { alignItems: 'center', gap: 2, width: 64 },
  tabTxt: { fontSize: 11, fontWeight: '600', color: C.mute },
  add: { width: 60, height: 60, borderRadius: 22, backgroundColor: C.lime, alignItems: 'center', justifyContent: 'center' },
});

const fp = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: C.bg, borderRadius: 24, padding: 20 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  monthTitle: { fontSize: 17, fontWeight: '700', color: C.ink },
  monthBtn: { alignSelf: 'center', marginBottom: 12, paddingVertical: 6, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: C.line },
  monthBtnOn: { backgroundColor: C.ink, borderColor: C.ink },
  monthBtnTxt: { fontSize: 14, fontWeight: '600', color: C.ink },
  monthBtnTxtOn: { color: C.bg },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekDay: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: C.mute },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  cellSel: { backgroundColor: C.ink, borderRadius: 99 },
  cellDis: { opacity: 0.3 },
  cellTxt: { fontSize: 15, fontWeight: '600', color: C.ink },
  cellTxtSel: { color: C.bg },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, gap: 12 },
  btnClear: { flex: 1, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  btnClearTxt: { fontSize: 15, fontWeight: '700', color: C.ink },
  btnApply: { flex: 1, height: 44, borderRadius: 14, backgroundColor: C.lime, alignItems: 'center', justifyContent: 'center' },
  btnApplyTxt: { fontSize: 15, fontWeight: '700', color: C.ink },
});
