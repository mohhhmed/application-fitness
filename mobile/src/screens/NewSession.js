import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons as Icon } from '@expo/vector-icons';
import { ACTIVITIES, actOf, createLog, loadActivities, updateLog } from '../api';
import { RESSENTI, inputValue, metric, toNum } from '../utils';
import { Button, C, Chip, Field, Header, Screen } from '../ui';
import { createMetric, getTrackedMetrics } from '../services/metrics';
import { SESSIONS_UNIT, getActiveObjectives } from '../services/objectives';

// Date locale au format AAAA-MM-JJ
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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
  tracked?.length ? tracked.filter((m) => m.name !== 'Durée').map((m) => ({ name: m.name, unit: m.unit })) : METRICS[a?.name] ?? [];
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

export default function NewSession({ log, activityId, nav }) {
  const duree0 = log && metric(log, 'Durée');
  const [activities, setActivities] = useState(() => ACTIVITIES);
  const [act, setAct] = useState(() =>
    log ? actOf(log) : ACTIVITIES.find((a) => String(a._id) === String(activityId)) || ACTIVITIES[0] || null,
  );
  const [selectedDate, setSelectedDate] = useState(log ? new Date(log.date) : new Date());
  const [showCal, setShowCal] = useState(false);
  const [duree, setDuree] = useState(duree0 ? inputValue(duree0) : '');
  const [fields, setFields] = useState(() => (log ? fromLog(log) : blank(act)));
  const [ressenti, setRessenti] = useState(log ? log.difficulty : 2);
  const [note, setNote] = useState(log?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [active, setActive] = useState({ key: '', list: [] }); // objectifs actifs sur l'activité à cette date (RG5)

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
          const current = act || (log ? actOf(log) : list.find((a) => String(a._id) === String(activityId)) || list[0]);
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
    }, [act, log, activityId])
  );

  // B20 : objectifs actifs sur l'activité à la date choisie. Leurs métriques deviennent obligatoires (RG5)
  const day = isoDay(selectedDate);
  const activeKey = `${act?._id}|${day}`;
  useEffect(() => {
    let alive = true;
    if (act?._id) {
      getActiveObjectives(act._id, day)
        .then((list) => { if (alive) setActive({ key: `${act._id}|${day}`, list }); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [act, day]);
  const objectives = active.key === activeKey ? active.list : [];

  // Métriques exigées par les objectifs actifs (la durée a son propre champ, un nombre de séances se compte seul)
  const required = objectives
    .flatMap((o) => o.metrics)
    .filter((m) => m.unit !== SESSIONS_UNIT && m.name !== 'Durée');
  const isRequired = (f) => required.some((m) => m.name === f.name && m.unit === f.unit);
  // Les métriques exigées absentes du formulaire y sont ajoutées
  const missing = required.filter((m) => !fields.some((f) => f.name === m.name && f.unit === m.unit));
  const allFields = missing.length ? [...fields, ...missing.map((m) => ({ name: m.name, unit: m.unit, value: '' }))] : fields;
  const setF = (i, patch) => setFields(allFields.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  // RG2 : date future refusée (le serveur la refuse aussi)
  const today = new Date(new Date().setHours(23, 59, 59, 999));
  const dateErr = selectedDate > today ? 'Une séance ne peut pas être datée dans le futur.' : '';
  const minutes = toNum('Durée', duree);
  const missingRequired = allFields.filter((f) => isRequired(f) && !(toNum(f.name, f.value) > 0));
  const canSave = !busy && !dateErr && minutes > 0 && !!act?._id && missingRequired.length === 0;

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
    const list = allFields
      .filter((f) => f.name.trim() && !isNaN(toNum(f.name, f.value)))
      .map((f) => ({ name: f.name.trim(), value: toNum(f.name, f.value), unit: (f.unit ?? '').trim(), custom: f.custom }));
    const body = {
      activity_id: act._id,
      date: new Date(Math.min(when, Date.now())).toISOString(),
      difficulty: ressenti,
      note: note.trim() || null,
      metrics: [...list.slice(0, 1), { name: 'Durée', value: minutes, unit: 'min' }, ...list.slice(1)],
    };
    try {
      // « + Autre » : la métrique saisie est créée dans le catalogue si elle n'existe pas encore
      for (const m of list.filter((item) => item.custom)) await createMetric(m.name, m.unit).catch(() => {});
      body.metrics = body.metrics.map(({ custom, ...m }) => m);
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
        {!!err && (
          <View style={[st.error, st.serverErr]}>
            <Icon name="alert-circle" size={20} color={C.ink} />
            <Text style={st.errorTxt}>{err}</Text>
          </View>
        )}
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

          {objectives.map((o) => (
            <View key={o.id} style={st.banner} accessibilityRole="alert">
              <Text style={st.bannerTitle}>Objectif actif : {o.name}</Text>
              <Text style={st.bannerTxt}>
                {o.metrics.some((m) => m.unit !== SESSIONS_UNIT)
                  ? `${o.metrics.filter((m) => m.unit !== SESSIONS_UNIT).map((m) => m.name).join(', ')} : obligatoire pour cette séance.`
                  : 'Cette séance compte pour l’objectif.'}
              </Text>
            </View>
          ))}

          <View style={st.metricsHead}>
            <Text style={st.caps}>MÉTRIQUES</Text>
            <Text style={st.hint}>{objectives.length ? 'Objectif actif : métriques obligatoires' : 'Aucun objectif actif : saisie libre'}</Text>
          </View>
          {/* Cocher / décocher les métriques suivies pour l'activité, ou en créer une */}
          <View style={st.chips}>
            <Chip small label="Choisir les métriques suivies" onPress={() => act && nav('metrics', act)} />
          </View>
          <View style={st.row}>
            {allFields.map((f, i) => (
              <Field
                key={i}
                style={f.full ? st.full : st.half}
                label={
                  f.custom ? (
                    <TextInput style={st.labelInput} placeholder="Nom" placeholderTextColor="#A9ABA9" value={f.name} onChangeText={(name) => setF(i, { name })} />
                  ) : isRequired(f) ? (
                    `${f.name} · obligatoire`
                  ) : (
                    f.name
                  )
                }
                error={isRequired(f) && !!f.value && !(toNum(f.name, f.value) > 0)}
                value={f.value}
                onChangeText={(value) => setF(i, { value })}
                placeholder="0"
                keyboardType={f.name === 'Allure' ? 'numbers-and-punctuation' : 'decimal-pad'}
                suffix={
                  f.custom ? (
                    <TextInput style={st.unitInput} placeholder="unité" placeholderTextColor="#A9ABA9" value={f.unit} onChangeText={(unit) => setF(i, { unit })} />
                  ) : (
                    f.unit
                  )
                }
              />
            ))}
          </View>
          <View style={st.chips}>
            {act?.name === 'Musculation' && !fields.some((f) => f.name === 'Séries') && (
              <Chip small label="+ Séries" onPress={() => add({ name: 'Séries', unit: 'séries' })} />
            )}
            {act?.name === 'Musculation' && !fields.some((f) => f.name === 'Calories') && (
              <Chip small label="+ Calories" onPress={() => add({ name: 'Calories', unit: 'kcal' })} />
            )}
            <Chip small label="+ Autre" onPress={() => add({ name: '', unit: '', custom: true })} />
          </View>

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
  banner: { borderLeftWidth: 3, borderLeftColor: C.ink, paddingLeft: 12, marginBottom: 16, gap: 2 },
  bannerTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  bannerTxt: { fontSize: 13, color: '#4A4D4A' },
  errorTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  metricsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  caps: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: C.mute },
  hint: { fontSize: 13, color: C.mute },
  labelTxt: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 8 },
  unitInput: { minWidth: 48, fontSize: 14, fontWeight: '600', color: C.mute, textAlign: 'right', padding: 0 },
  labelInput: { fontSize: 14, fontWeight: '600', color: C.ink, marginBottom: 8, padding: 0 },
  seg: { flexDirection: 'row', backgroundColor: C.soft, borderRadius: 16, padding: 4 },
  segItem: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  segOn: { backgroundColor: C.bg, borderColor: C.line },
  segTxt: { fontSize: 15, fontWeight: '600', color: C.mute },
  serverErr: { marginHorizontal: 24, marginTop: 8, marginBottom: 0 },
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
