import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { actOf, history, loadActivities } from '../api';
import { RESSENTI, dayLabel, metric, monthLabel, num, summary } from '../utils';
import { C, Chip, ICON, IconBox, Screen } from '../ui';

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

export default function Journal({ nav }) {
  const [activities, setActivities] = useState([]);
  const [filter, setFilter] = useState(null); // null = Toutes, sinon une activité
  const [logs, setLogs] = useState(null);
  const [err, setErr] = useState('');

  // Activités de l'utilisateur (catalogue + personnelles), puis historique du plus récent au plus ancien (trié par l'API)
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadActivities()
        .then((list) => {
          if (!alive) return;
          setActivities(list);
          return history(filter?._id);
        })
        .then((res) => {
          if (alive && res) setLogs(res);
        })
        .catch((e) => {
          if (alive) setErr(e.message);
        });
      return () => {
        alive = false;
      };
    }, [filter])
  );

  const choose = (a) => {
    setLogs(null); // affiche le chargement pendant la nouvelle requête
    setErr('');
    setFilter(a);
  };

  const now = new Date();
  const month = (logs || []).filter((l) => {
    const d = new Date(l.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  const km = month.reduce((sum, l) => {
    const m = metric(l, 'Distance');
    return sum + (m?.unit === 'km' ? m.value : 0);
  }, 0);

  const groups = [];
  (logs || []).forEach((l) => {
    const d = new Date(l.date);
    const last = groups[groups.length - 1];
    if (last && last.k === d.toDateString()) last.items.push(l);
    else groups.push({ k: d.toDateString(), d, items: [l] });
  });

  return (
    <Screen>
      <View style={st.top}>
        <Text style={st.h1}>Journal</Text>
        <View style={st.topRight}>
          <Pressable style={st.actBtn} onPress={() => nav('activities')}>
            <Icon name="lightning-bolt" size={18} color={C.ink} />
            <Text style={st.actBtnTxt}>Activités</Text>
          </Pressable>
          <View style={st.search}>
            <Icon name="magnify" size={22} color={C.ink} />
          </View>
        </View>
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>
          {[null, ...activities].map((a) => (
            <Chip key={a?._id ?? 'all'} label={a ? a.name.split(' ')[0] : 'Toutes'} on={a === filter} onPress={() => choose(a)} />
          ))}
        </ScrollView>
      </View>

      <View style={st.monthRow}>
        <View style={st.month}>
          <Icon name="calendar-blank-outline" size={18} color={C.ink} />
          <Text style={st.monthTxt}>{monthLabel(now)}</Text>
        </View>
        <Text style={st.total}>
          <Text style={{ fontWeight: '700', color: C.ink }}>
            {month.length} séance{month.length > 1 ? 's' : ''}
          </Text>
          {km ? ` · ${num(km)} km` : ''}
        </Text>
      </View>

      <ScrollView contentContainerStyle={st.list}>
        {logs === null && !err && <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} />}
        {!!err && <Text style={st.empty}>{err}</Text>}
        {logs?.length === 0 && <Text style={st.empty}>Aucune séance pour le moment.</Text>}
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
    </Screen>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  h1: { fontSize: 32, fontWeight: '800', color: C.ink },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line },
  actBtnTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  search: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  chips: { paddingHorizontal: 24, gap: 8 },
  monthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, marginTop: 16 },
  month: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: C.line },
  monthTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  total: { fontSize: 14, color: C.mute },
  list: { paddingHorizontal: 24, paddingBottom: 24 },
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
