import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { ACTIVITIES, actOf, createLog, loadActivities, updateLog } from '../api';
import { RESSENTI, inputValue, metric, toNum } from '../utils';
import { Button, C, Chip, Field, Header, Screen } from '../ui';
import { createMetric, getMetrics, getTrackedMetrics, setTrackedMetrics } from '../services/metrics';

// ── Calendrier popup ────────────────────────────────────────────────────────
const JOURS_COURT = ['Di', 'Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa'];
const MOIS_NOM = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

function CalendarPicker({ visible, selected, onSelect, onClose }) {
  const today = new Date();
  const [viewing, setViewing] = useState(() => {
    const d = selected ?? today;
    return { year: d.getFullYear(), month: d.getMonth() };
  });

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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={cal.overlay} onPress={onClose}>
        <Pressable style={cal.card} onPress={() => {}}>
          <View style={cal.nav}>
            <Pressable onPress={prevMonth} hitSlop={10}><Icon name="chevron-left" size={24} color={C.ink} /></Pressable>
            <Text style={cal.monthTitle}>{MOIS_NOM[month]} {year}</Text>
            <Pressable onPress={nextMonth} hitSlop={10}><Icon name="chevron-right" size={24} color={C.ink} /></Pressable>
          </View>
          <View style={cal.weekRow}>
            {JOURS_COURT.map(j => <Text key={j} style={cal.weekDay}>{j}</Text>)}
          </View>
          <View style={cal.grid}>
            {cells.map((d, i) => {
              if (!d) return <View key={`e${i}`} style={cal.cell} />;
              const date = new Date(year, month, d);
              const isFuture = date > today;
              const isSelected = selected && date.toDateString() === selected.toDateString();
              return (
                <Pressable
                  key={d}
                  style={[cal.cell, isSelected && cal.cellSelected, isFuture && cal.cellDisabled]}
                  onPress={() => { if (!isFuture) { onSelect(date); onClose(); } }}
                >
                  <Text style={[cal.cellTxt, isSelected && cal.cellTxtSelected, isFuture && { color: C.line }]}>{d}</Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// Métriques proposées par défaut, si l'utilisateur n'a pas encore choisi ses métriques suivies (carte B9).
// Elles doivent exister dans le catalogue (GET /metrics).
const METRICS = {
  'Course à pied': [{ name: 'Distance', unit: 'km', full: true }, { name: 'Allure', unit: 'min/km' }, { name: 'FC moyenne', unit: 'bpm' }],
  Musculation: [{ name: 'Charge', unit: 'kg' }, { name: 'Répétitions', unit: 'reps' }],
  Natation: [{ name: 'Distance natation', unit: 'm', full: true }],
};
// Champs du formulaire : les métriques suivies pour l'activité (GET /activities/{id}/metrics), sinon celles par défaut.
// La durée a son propre champ.
const defaults = (a, tracked) =>
  tracked?.length ? tracked.filter((m) => m.name !== 'Durée').map((m) => ({ name: m.name, unit: m.unit })) : METRICS[a.name] ?? [];
const blank = (a, tracked) => defaults(a, tracked).map((f) => ({ ...f, value: '' }));

// Séance existante -> champs du formulaire (modification)
const fromLog = (log, tracked) => {
  const known = blank(actOf(log), tracked).map((f) => {
    const m = metric(log, f.name);
    return m ? { ...f, value: inputValue(m) } : f;
  });
  const extra = log.metrics
    .filter((m) => m.name !== 'Durée' && !known.some((f) => f.name === m.name))
    .map((m) => ({ name: m.name, unit: m.unit, value: inputValue(m) }));
  return [...known, ...extra];
};

export default function NewSession({ log, nav }) {
  const duree0 = log && metric(log, 'Durée');
  const [activities, setActivities] = useState(() => ACTIVITIES);
  const [act, setAct] = useState(() => (log ? actOf(log) : ACTIVITIES[0] || null));
  const [selectedDate, setSelectedDate] = useState(log ? new Date(log.date) : new Date());
  const [showCal, setShowCal] = useState(false);
  const [duree, setDuree] = useState(duree0 ? inputValue(duree0) : '');
  const [fields, setFields] = useState(() => (log ? fromLog(log) : blank(act)));
  const [ressenti, setRessenti] = useState(log ? log.difficulty : 2);
  const [note, setNote] = useState(log?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mine, setMine] = useState(null); // formulaire « ma métrique » { name, unit } ; null = fermé

  const setF = (i, patch) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const add = (f) => setFields((fs) => [...fs, { ...f, value: '' }]);
  const pick = (a) => {
    setAct(a);
    if (a?._id) {
      getTrackedMetrics(a._id)
        .then((tracked) => setFields(blank(a, tracked)))
        .catch(() => setFields(blank(a)));
    } else {
      setFields(blank(a));
    }
  };

  // Chargement des activités (catalogue + personnelles) et des métriques suivies
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadActivities()
        .then((list) => {
          if (!alive) return;
          setActivities(list);
          const current = act || (log ? actOf(log) : list[0]);
          if (!act && current) {
            setAct(current);
          }
          const target = act || current;
          if (target?._id) {
            getTrackedMetrics(target._id)
              .then((tracked) => {
                if (alive) {
                  setFields(log && String(target._id) === String(log.activity_id) ? fromLog(log, tracked) : blank(target, tracked));
                }
              })
              .catch(() => {});
          }
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [act, log])
  );

  // Crée une métrique personnelle, la suit pour cette activité (avec les champs déjà affichés) et ajoute son champ
  const createMine = async () => {
    setErr('');
    try {
      const created = await createMetric(mine.name.trim(), mine.unit.trim());
      const all = [...(await getMetrics()), created];
      const names = [...new Set(['Durée', ...fields.map((f) => f.name.trim()), created.name])];
      await setTrackedMetrics(act._id, names.map((n) => all.find((m) => m.name === n)?.id).filter(Boolean));
      add({ name: created.name, unit: created.unit });
      setMine(null);
    } catch (e) {
      setErr(e.message);
    }
  };

  // RG2 : date future refusée (le serveur la refuse aussi)
  const today = new Date(new Date().setHours(23, 59, 59, 999));
  const dateErr = selectedDate > today ? 'Une séance ne peut pas être datée dans le futur.' : '';
  const minutes = toNum('Durée', duree);
  const canSave = !busy && !dateErr && minutes > 0 && !!act?._id;

  const save = async () => {
    setBusy(true);
    setErr('');
    const when = new Date(selectedDate);
    if (log) {
      const orig = new Date(log.date);
      when.setHours(orig.getHours(), orig.getMinutes());
    } else {
      const now = new Date();
      when.setHours(now.getHours(), now.getMinutes());
    }
    const list = fields
      .filter((f) => f.name.trim() && !isNaN(toNum(f.name, f.value)))
      .map((f) => ({ name: f.name.trim(), value: toNum(f.name, f.value), unit: f.unit }));
    const body = {
      activity_id: act._id,
      date: new Date(Math.min(when, Date.now())).toISOString(),
      difficulty: ressenti,
      note: note.trim() || null,
      metrics: [...list.slice(0, 1), { name: 'Durée', value: minutes, unit: 'min' }, ...list.slice(1)],
    };
    try {
      if (log) await updateLog(log._id, body);
      else await createLog(body);
      nav('journal');
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title={log ? 'Modifier la séance' : 'Nouvelle séance'} icon="close" onPress={() => nav(log ? 'session' : 'journal', log)} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!!err && <Text style={st.serverErr}>{err}</Text>}
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">

          {/* Choix de l'activité (catalogue + personnelles) */}
          <View style={st.chips}>
            {activities.map((a) => (
              <Chip
                key={a._id ?? a.id}
                label={a.name}
                on={String(a._id ?? a.id) === String(act?._id ?? act?.id)}
                onPress={() => pick(a)}
              />
            ))}
          </View>

          <View style={st.row}>
            {/* Date : tap → calendrier popup */}
            <Pressable style={[st.half, st.dateBtn]} onPress={() => setShowCal(true)}>
              <Text style={st.dateBtnLabel}>Date</Text>
              <View style={st.dateBtnBox}>
                <Text style={st.dateBtnTxt}>
                  {selectedDate.toDateString() === new Date().toDateString()
                    ? "Aujourd'hui"
                    : `${String(selectedDate.getDate()).padStart(2,'0')}/${String(selectedDate.getMonth()+1).padStart(2,'0')}/${selectedDate.getFullYear()}`}
                </Text>
                <Icon name="calendar-blank-outline" size={22} color={C.ink} />
              </View>
            </Pressable>
            <Field style={st.half} label="Durée" value={duree} onChangeText={setDuree} placeholder="0" keyboardType="decimal-pad" suffix="min" />
          </View>
          {!!dateErr && (
            <View style={st.error}>
              <Icon name="alert-circle" size={20} color={C.ink} />
              <Text style={st.errorTxt}>{dateErr}</Text>
            </View>
          )}

          <View style={st.metricsHead}>
            <Text style={st.caps}>MÉTRIQUES</Text>
            <Text style={st.hint}>Aucun objectif actif : saisie libre</Text>
          </View>
          <View style={st.chips}>
            <Chip small label="Choisir les métriques suivies" onPress={() => nav('metrics', act)} />
          </View>
          <View style={st.row}>
            {fields.map((f, i) => (
              <Field
                key={i}
                style={f.full ? st.full : st.half}
                label={
                  f.custom ? (
                    <TextInput style={st.labelInput} placeholder="Nom" placeholderTextColor="#A9ABA9" value={f.name} onChangeText={(name) => setF(i, { name })} />
                  ) : (
                    f.name
                  )
                }
                value={f.value}
                onChangeText={(value) => setF(i, { value })}
                placeholder="0"
                keyboardType={f.name === 'Allure' ? 'numbers-and-punctuation' : 'decimal-pad'}
                suffix={f.unit}
              />
            ))}
          </View>
          <View style={st.chips}>
            <Chip small label={mine ? 'Annuler' : 'Ajouter une métrique'} onPress={() => setMine(mine ? null : { name: '', unit: '' })} />
          </View>
          {mine && (
            <View style={st.row}>
              <Field style={st.half} label="Nom" value={mine.name} onChangeText={(name) => setMine({ ...mine, name })} placeholder="Ex. Pompes" />
              <Field style={st.half} label="Unité" value={mine.unit} onChangeText={(unit) => setMine({ ...mine, unit })} placeholder="Ex. reps" />
              <View style={st.chips}>
                <Chip small label="Créer la métrique" on={!!(mine.name.trim() && mine.unit.trim())} onPress={() => mine.name.trim() && mine.unit.trim() && createMine()} />
              </View>
            </View>
          )}
          {act.name === 'Musculation' && (
            <View style={st.chips}>
              {!fields.some((f) => f.name === 'Séries') && <Chip small label="+ Séries" onPress={() => add({ name: 'Séries', unit: 'séries' })} />}
              {!fields.some((f) => f.name === 'Calories') && <Chip small label="+ Calories" onPress={() => add({ name: 'Calories', unit: 'kcal' })} />}
            </View>
          )}

          <Text style={[st.labelTxt, { marginTop: 20 }]}>Ressenti</Text>
          <View style={st.seg}>
            {RESSENTI.map((r, i) => {
              const on = ressenti === i + 1;
              return (
                <Pressable key={r} style={[st.segItem, on && st.segOn]} onPress={() => setRessenti(i + 1)}>
                  <Text style={[st.segTxt, on && { color: C.ink, fontWeight: '700' }]}>{r}</Text>
                </Pressable>
              );
            })}
          </View>

          <Field style={{ marginTop: 20 }} label="Commentaire" placeholder="Optionnel" value={note} onChangeText={setNote} />
        </ScrollView>

        <View style={st.foot}>
          <Button label="Enregistrer" disabled={!canSave} onPress={save} />
        </View>
      </KeyboardAvoidingView>

      <CalendarPicker
        visible={showCal}
        selected={selectedDate}
        onSelect={(d) => setSelectedDate(d)}
        onClose={() => setShowCal(false)}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  dateBtn: { marginBottom: 16 },
  dateBtnLabel: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 8 },
  dateBtnBox: { height: 48, borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateBtnTxt: { fontSize: 16, color: C.ink },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  half: { width: '48%', marginBottom: 16 },
  full: { width: '100%', marginBottom: 16 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 },
  errorTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  metricsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  caps: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: C.mute },
  hint: { fontSize: 13, color: C.mute },
  labelTxt: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 8 },
  labelInput: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 8, padding: 0 },
  seg: { flexDirection: 'row', backgroundColor: C.soft, borderRadius: 16, padding: 4 },
  segItem: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  segOn: { backgroundColor: C.bg, borderColor: C.line },
  segTxt: { fontSize: 15, fontWeight: '600', color: C.mute },
  serverErr: { marginHorizontal: 24, marginTop: 8, fontSize: 14, fontWeight: '600', color: '#C0392B' },
  foot: { paddingHorizontal: 24, paddingBottom: 24, paddingTop: 8 },
});

const cal = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: C.bg, borderRadius: 24, padding: 20 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  monthTitle: { fontSize: 17, fontWeight: '700', color: C.ink },
  weekRow: { flexDirection: 'row', marginBottom: 8 },
  weekDay: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: C.mute },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  cellSelected: { backgroundColor: C.ink, borderRadius: 99 },
  cellDisabled: { opacity: 0.3 },
  cellTxt: { fontSize: 15, fontWeight: '600', color: C.ink },
  cellTxtSelected: { color: C.bg },
});
