import { Redirect, useRouter } from "expo-router";

import { useAuth } from "../lib/auth";
import Activities from "../screens/Activities";

export default function ActivitiesPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  if (loading) return null;
  if (!user) return <Redirect href="/" />;

  const nav = (name: string) => {
    if (name === "back") {
      if (router.canGoBack()) router.back();
      else router.replace("/journal");
    } else if (name === "journal") router.replace("/journal");
    else if (name === "new") router.push("/new-session");
    else if (name === "profile") router.push("/welcome");
  };

  return <Activities nav={nav} />;
}
