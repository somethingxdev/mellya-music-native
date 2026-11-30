import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { secureStorage } from "swiftui-svelte/native";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export function connectLibrary() {
  if (!url || !key) return null;
  if (!url.startsWith("https://") || !key.startsWith("sb_publishable_"))
    throw new Error("The library needs an HTTPS Supabase URL and a publishable key.");

  return createClient(url, key, {
    auth: {
      detectSessionInUrl: false,
      persistSession: true,
      storage: {
        getItem: secureStorage.get,
        setItem: secureStorage.set,
        removeItem: secureStorage.delete,
      },
    },
  });
}

export type LibraryTrack = {
  track_id: string; title: string; artist: string; duration: number; thumbnail: string | null;
};

export async function recentLikes(api: SupabaseClient, signal: AbortSignal) {
  const { data, error } = await api
    .from("likes")
    .select("track_id, title, artist, duration, thumbnail")
    .not("track_id", "like", "up:%")
    .order("created_at", { ascending: false })
    .order("track_id")
    .limit(50)
    .abortSignal(signal)
    .overrideTypes<LibraryTrack[], { merge: false }>();
  if (error) throw new Error(error.message);
  return data;
}
