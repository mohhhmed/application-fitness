import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { actOf, deleteLog, history } from '../api';
import { RESSENTI, longDate, num, show } from '../utils';
import { SESSIONS_UNIT, getActiveObjectives } from '../services/objectives';
import { Button, C, Header, ICON, IconBox, Screen } from '../ui';

export default function Session({ log: initial, nav }) {
  const [log, setLog] = useState(initial);
  const a = actOf(log);

  // Au retour de « Modifier », on recharge la séance pour afficher les nouvelles valeurs
  useFocusEffect(
    useCallback(() => {
      history()
        .then((logs) => { const fresh = logs.find((l) => l._id === initial._id); if (fresh) setLog(fresh); })
        .catch(() => {});
    }, [initial._id]),
  );
  const [objectives, setObjectives] = useState([]);

  // Objectifs auxquels cette séance contribue (RG6 : séance datée dans leur période)
  useEffect(() => {
    const d = new Date(log.date);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    getActiveObjectives(log.activity_id, day).then(setObjectives).catch(() => {});
  }, [log]);

  const contribution = (o) => {
    const parts = o.metrics.map((target) => {
      if (target.unit === SESSIONS_UNIT) return '+1 séance';
      const value = log.metrics.filter((m) => m.name === target.name && m.unit === target.unit).reduce((t, m) => t + m.value, 0);
      return `+${num(value)} ${target.unit}`;
    });
    return `${parts.length ? parts.join(', ') : '+1 séance'} sur la période en cours.`;
  };

  const cards = [...log.metrics.map((m) => [m.name, ...show(m)]), ['Ressenti', RESSENTI[log.difficulty - 1], '']];

  const remove = () =>
    Alert.alert('Supprimer cette séance ?', 'Cette action est définitive.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: () =>
          deleteLog(log._id)
            .then(() => nav('journal'))
            .catch((e) => Alert.alert('Erreur', e.message)),
      },
    ]);

  return (
    <Screen>
      <Header title="Séance" icon="chevron-left" onPress={() => nav('journal')} />
      <ScrollView contentContainerStyle={st.body}>
        <View style={st.top}>
          <IconBox name={ICON[a.name]} size={64} />
          <View>
            <Text style={st.name}>{a.name}</Text>
            <Text style={st.date}>{longDate(new Date(log.date))}</Text>
          </View>
        </View>

        <View style={st.grid}>
          {cards.map(([label, value, unit]) => (
            <View key={label} style={st.cell}>
              <Text style={st.label}>{label.toUpperCase()}</Text>
              <Text style={st.value}>
                {value}
                {!!unit && <Text style={st.unit}> {unit}</Text>}
              </Text>
            </View>
          ))}
        </View>

        {!!log.note && (
          <>
            <Text style={[st.label, { marginTop: 4 }]}>COMMENTAIRE</Text>
            <Text style={st.note}>{log.note}</Text>
          </>
        )}

        {objectives.map((o) => (
          <View key={o.id} style={st.objective}>
            <Text style={st.objectiveTitle}>Compte pour l’objectif {o.name}</Text>
            <Text style={st.objectiveTxt}>{contribution(o)}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={st.foot}>
        <View style={{ flex: 1 }}>
          <Button outline label="Modifier" onPress={() => nav('new', log)} />
        </View>
        <Pressable style={st.del} onPress={remove}>
          <Text style={st.delTxt}>Supprimer</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  body: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 24 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 },
  name: { fontSize: 24, fontWeight: '800', color: C.ink },
  date: { fontSize: 14, color: C.mute, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  cell: { width: '48%', borderWidth: 1, borderColor: C.line, borderRadius: 22, padding: 16, marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: C.mute },
  value: { fontSize: 30, fontWeight: '800', color: C.ink, marginTop: 6 },
  unit: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 16, color: C.ink, marginTop: 8, lineHeight: 22 },
  objective: { borderLeftWidth: 3, borderLeftColor: C.lime, paddingLeft: 12, marginTop: 16, gap: 2 },
  objectiveTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  objectiveTxt: { fontSize: 13, color: C.mute },
  foot: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingBottom: 24, paddingTop: 8 },
  del: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 52 },
  delTxt: { fontSize: 16, fontWeight: '700', color: C.ink, textDecorationLine: 'underline' },
});
