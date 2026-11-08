import { useRouter } from "expo-router";

import Activities from "../../screens/Activities";

/** Onglet « Activités » (maquette 2, écran 6). */
export default function ActivitiesPage() {
  const router = useRouter();

  const nav = (name: string, activity?: { id: string; name: string }) => {
    if (name === "new") router.push("/new-session");
    else if (name === "stats" && activity)
      router.push({ pathname: "/activite/[id]/stats", params: { id: activity.id, name: activity.name } });
  };

  return <Activities nav={nav} />;
}
