import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { MaterialCommunityIcons as Icon } from "@expo/vector-icons";

import { Screen, IconBox, Field, Button, C, ICON } from "../ui";
import {
  getActivities,
  getArchivedActivities,
  createActivity,
  renameActivity,
  archiveActivity,
  chooseActivity,
  getChosenActivityIds,
  getActivityFrequencies,
  saveActivityFrequency,
  deleteActivityFrequency,
} from "../services/activities";

const TABS = ["Mes activités", "Catalogue", "Archivées"];

const TitleBar = ({ title, onBack, onCreate }) => (
  <View style={st.titleBar}>
    {onBack && (
      <Pressable
        style={st.backBtn}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Retour"
      >
        <Icon name="chevron-left" size={24} color={C.ink} />
      </Pressable>
    )}
    <Text style={st.title}>{title}</Text>
    <Pressable style={st.createPill} onPress={onCreate}>
      <Icon name="plus" size={16} color={C.bg} />
      <Text style={st.createTxt}>Créer</Text>
    </Pressable>
  </View>
);

export default function Activities({ nav }) {
  const [tab, setTab] = useState("Mes activités");
  const [activities, setActivities] = useState([]);
  const [archived, setArchived] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [archiveUnavailable, setArchiveUnavailable] = useState(false);

  // Activités du catalogue cochées parmi les suggestions (enregistrées sur le serveur)
  const [adopted, setAdopted] = useState([]);

  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [targetPerWeek, setTargetPerWeek] = useState("3");
  const [frequencies, setFrequencies] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    else setRefreshing(true);

    setError("");

    try {
      const list = await getActivities();
      setActivities(list.filter((a) => !a.is_archived));
      setAdopted(await getChosenActivityIds());

      try {
        const frequencyList = await getActivityFrequencies();

        setFrequencies(
          Object.fromEntries(
            frequencyList.map((item) => [
              item.activity_id,
              item.target_per_week,
            ]),
          ),
        );
      } catch (frequencyError) {
        console.error(
          "Erreur lors du chargement des fréquences:",
          frequencyError,
        );
        setFrequencies({});
      }

      try {
        const old = await getArchivedActivities();
        setArchived(old);
        setArchiveUnavailable(false);
      } catch (e) {
        // L'endpoint des activités archivées n'est pas encore disponible.
        if (e.status === 404 || e.status === 405) {
          setArchived([]);
          setArchiveUnavailable(true);
        } else {
          console.error(
            "Erreur lors du chargement des activités archivées:",
            e,
          );
          setArchived([]);
          setArchiveUnavailable(true);
        }
      }
    } catch (e) {
      setError(e.message || "Impossible de charger les activités.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const catalogue = activities.filter((a) => a.user_id === null);

  const mine = activities.filter(
    (a) => a.user_id !== null || adopted.includes(a.id),
  );

  const suggestions = catalogue.filter((a) => !adopted.includes(a.id));

  const visibleActivities =
    tab === "Mes activités" ? mine : tab === "Catalogue" ? catalogue : archived;

  const adopt = async (activity) => {
    setAdopted((current) => [...current, activity.id]);
    try {
      await chooseActivity(activity.id);
    } catch (e) {
      setAdopted((current) => current.filter((id) => id !== activity.id));
      Alert.alert(
        "Erreur",
        e.message || "Impossible d’ajouter cette activité.",
      );
    }
  };

  const openCreate = () => {
    setEditing(null);
    setName("");
    setFormError("");
    setModalVisible(true);
    setTargetPerWeek("3");
  };

  const openRename = (activity) => {
    setEditing(activity);
    setName(activity.name);
    setFormError("");
    setModalVisible(true);
    setTargetPerWeek(String(frequencies[activity.id] ?? 3));
  };

  const closeModal = () => {
    if (saving) return;
    setModalVisible(false);
    setEditing(null);
    setName("");
    setFormError("");
    setTargetPerWeek("3");
  };

  const saveActivity = async () => {
    const cleanName = name.trim();
    const target = Number(targetPerWeek);

    if (!cleanName) {
      setFormError("Le nom de l’activité est obligatoire.");
      return;
    }

    if (!Number.isInteger(target) || target < 1) {
      setFormError("La fréquence doit être un nombre entier supérieur à 0.");
      return;
    }

    setSaving(true);
    setFormError("");

    try {
      let activityId;

      if (editing) {
        await renameActivity(editing.id, cleanName);
        activityId = editing.id;
      } else {
        const createdActivity = await createActivity(cleanName);
        activityId = createdActivity.id;
      }

      await saveActivityFrequency(activityId, target);

      setModalVisible(false);
      setEditing(null);
      setName("");
      setTargetPerWeek("3");

      await load(false);
    } catch (e) {
      if (e.status === 409) {
        setFormError("Une activité avec ce nom existe déjà.");
      } else if (e.status === 422) {
        setFormError("Le nom ou la fréquence saisi est invalide.");
      } else {
        setFormError(e.message || "Une erreur est survenue.");
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmArchive = (activity) => {
    Alert.alert(
      "Archiver cette activité ?",
      `« ${activity.name} » ne sera plus disponible dans vos activités actives. Les séances déjà enregistrées seront conservées dans le Journal.`,
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Archiver",
          style: "destructive",
          onPress: async () => {
            try {
              await archiveActivity(activity.id);
              await load(false);
            } catch (e) {
              Alert.alert(
                "Erreur",
                e.message || "Impossible d’archiver cette activité.",
              );
            }
          },
        },
      ],
    );
  };

  const renderActivity = (activity, personalActivity) => {
    const isAdopted = adopted.includes(activity.id);

    return (
      <Pressable
        key={activity.id}
        style={st.activityCard}
        onPress={() => tab !== "Archivées" && nav("stats", activity)}
      >
        <IconBox name={ICON[activity.name]} size={48} />

        <View style={st.activityInfo}>
          <Text style={st.activityName}>{activity.name}</Text>
          {personalActivity && <Text style={st.personalLabel}>Perso</Text>}
        </View>

        {personalActivity && tab === "Mes activités" && (
          <View style={st.actions}>
            <Pressable
              onPress={() => openRename(activity)}
              hitSlop={10}
              accessibilityLabel={`Renommer ${activity.name}`}
            >
              <Icon name="pencil-outline" size={21} color={C.ink} />
            </Pressable>

            <Pressable
              onPress={() => confirmArchive(activity)}
              hitSlop={10}
              accessibilityLabel={`Archiver ${activity.name}`}
            >
              <Icon name="archive-outline" size={21} color={C.ink} />
            </Pressable>
          </View>
        )}

        {tab === "Catalogue" && (
          <Pressable
            onPress={() => !isAdopted && adopt(activity)}
            disabled={isAdopted}
            hitSlop={10}
            accessibilityLabel={
              isAdopted
                ? `${activity.name} déjà ajoutée`
                : `Ajouter ${activity.name} à mes activités`
            }
          >
            <Icon
              name={isAdopted ? "check-circle" : "plus-circle-outline"}
              size={24}
              color={C.ink}
            />
          </Pressable>
        )}

        {tab !== "Archivées" && (
          <Icon name="chevron-right" size={22} color={C.mute} />
        )}
      </Pressable>
    );
  };

  return (
    <Screen>
      <TitleBar
        title="Activités"
        onBack={() => nav("back")}
        onCreate={openCreate}
      />

      <View style={st.tabContainer}>
        {TABS.map((item) => (
          <Pressable
            key={item}
            onPress={() => setTab(item)}
            style={[st.tabButton, tab === item && st.tabButtonActive]}
          >
            <Text
              style={[st.tabButtonText, tab === item && st.tabButtonTextActive]}
            >
              {item}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={st.sectionHead}>
        <Text style={st.sectionTitle}>{tab}</Text>
        <Text style={st.count}>{visibleActivities.length}</Text>
      </View>

      <ScrollView
        contentContainerStyle={st.list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <ActivityIndicator color={C.ink} style={st.loader} />
        ) : error ? (
          <View style={st.emptyBlock}>
            <Icon name="wifi-off" size={30} color={C.mute} />
            <Text style={st.emptyText}>{error}</Text>
            <Pressable onPress={() => load()} style={st.retry}>
              <Text style={st.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : tab === "Archivées" && archiveUnavailable ? (
          <View style={st.emptyBlock}>
            <Icon name="archive-outline" size={30} color={C.mute} />
            <Text style={st.emptyText}>
              La récupération des activités archivées sera disponible après la
              mise à jour du serveur.
            </Text>
          </View>
        ) : visibleActivities.length === 0 ? (
          <View style={st.emptyBlock}>
            <Icon name="heart-pulse" size={30} color={C.mute} />
            <Text style={st.emptyText}>
              {tab === "Mes activités"
                ? "Aucune activité pour le moment : cochez-en parmi les suggestions."
                : "Aucune activité archivée."}
            </Text>
          </View>
        ) : (
          visibleActivities.map((activity) =>
            renderActivity(activity, activity.user_id !== null),
          )
        )}

        {tab === "Mes activités" &&
          !loading &&
          !error &&
          suggestions.length > 0 && (
            <View style={st.suggestions}>
              <Text style={st.suggestionTitle}>Suggestions</Text>
              {suggestions.map((activity) => (
                <View key={activity.id} style={st.suggestionRow}>
                  <IconBox name={ICON[activity.name]} size={40} />
                  <Text style={st.suggestionName}>{activity.name}</Text>
                  <Pressable
                    onPress={() => adopt(activity)}
                    hitSlop={10}
                    accessibilityLabel={`Ajouter ${activity.name} à mes activités`}
                  >
                    <Icon name="check-circle-outline" size={24} color={C.ink} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
      </ScrollView>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
      >
        <View style={st.modalOverlay}>
          <View style={st.modalCard}>
            <View style={st.modalHeader}>
              <Text style={st.modalTitle}>
                {editing ? "Renommer activité" : "Nouvelle activité"}
              </Text>
              <Pressable onPress={closeModal} disabled={saving} hitSlop={10}>
                <Icon name="close" size={24} color={C.ink} />
              </Pressable>
            </View>

            <Field
              label="Nom de l’activité"
              value={name}
              onChangeText={(value) => {
                setName(value);
                setFormError("");
              }}
              placeholder="Ex. Escalade"
              maxLength={100}
              autoFocus
              error={!!formError}
            />

            <View style={st.frequencyContainer}>
              <Text style={st.frequencyLabel}>Fréquence cible par semaine</Text>

              <View style={st.frequencyOptions}>
                {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setTargetPerWeek(String(value))}
                    style={[
                      st.frequencyOption,
                      Number(targetPerWeek) === value &&
                        st.frequencyOptionActive,
                    ]}
                  >
                    <Text
                      style={[
                        st.frequencyOptionText,
                        Number(targetPerWeek) === value &&
                          st.frequencyOptionTextActive,
                      ]}
                    >
                      {value}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {!!formError && <Text style={st.formError}>{formError}</Text>}

            <View style={st.modalActions}>
              <View style={st.modalButton}>
                <Button
                  label="Annuler"
                  outline
                  disabled={saving}
                  onPress={closeModal}
                />
              </View>
              <View style={st.modalButton}>
                <Button
                  label={editing ? "Enregistrer" : "Créer"}
                  disabled={saving || !name.trim()}
                  onPress={saveActivity}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const st = StyleSheet.create({
  titleBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 24,
    marginTop: 16,
    marginBottom: 20,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  title: {
    flex: 1,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    color: C.ink,
  },
  createPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: C.ink,
  },
  createTxt: {
    fontSize: 14,
    fontWeight: "700",
    color: C.bg,
  },
  tabContainer: {
    flexDirection: "row",
    marginHorizontal: 24,
    backgroundColor: C.soft,
    borderRadius: 16,
    padding: 4,
  },
  tabButton: {
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    paddingHorizontal: 3,
  },
  tabButtonActive: {
    backgroundColor: C.ink,
  },
  tabButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: C.mute,
  },
  tabButtonTextActive: {
    color: "#FFFFFF",
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 24,
    marginTop: 22,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: C.ink,
  },
  count: {
    fontSize: 13,
    color: C.mute,
  },
  list: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  loader: {
    marginTop: 40,
  },
  activityCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 20,
    padding: 12,
    marginBottom: 10,
    gap: 12,
  },
  activityInfo: {
    flex: 1,
    gap: 4,
  },
  activityName: {
    fontSize: 16,
    fontWeight: "700",
    color: C.ink,
  },
  personalLabel: {
    fontSize: 11,
    color: C.mute,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    paddingHorizontal: 4,
  },
  suggestions: {
    marginTop: 22,
    gap: 10,
  },
  suggestionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: C.ink,
    marginBottom: 4,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  suggestionName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: C.ink,
  },
  emptyBlock: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    marginTop: 38,
  },
  emptyText: {
    color: C.mute,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 21,
  },
  retry: {
    padding: 10,
  },
  retryText: {
    color: C.ink,
    fontWeight: "700",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: C.bg,
    borderRadius: 24,
    padding: 22,
    gap: 18,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: {
    fontSize: 21,
    fontWeight: "800",
    color: C.ink,
  },
  formError: {
    color: "#C0392B",
    fontSize: 13,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
  },
  modalButton: {
    flex: 1,
  },
  frequencyContainer: {
    gap: 10,
  },

  frequencyLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: C.ink,
  },

  frequencyOptions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
  },

  frequencyOption: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },

  frequencyOptionActive: {
    backgroundColor: C.ink,
    borderColor: C.ink,
  },

  frequencyOptionText: {
    fontSize: 14,
    fontWeight: "700",
    color: C.ink,
  },

  frequencyOptionTextActive: {
    color: "#FFFFFF",
  },
});
