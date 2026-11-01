import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { actOf, deleteLog } from '../api';
import { RESSENTI, longDate, show } from '../utils';
import { Button, C, Header, ICON, IconBox, Screen } from '../ui';

export default function Session({ log, nav }) {
  const a = actOf(log);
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
  foot: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingBottom: 24, paddingTop: 8 },
  del: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 52 },
  delTxt: { fontSize: 16, fontWeight: '700', color: C.ink, textDecorationLine: 'underline' },
});
