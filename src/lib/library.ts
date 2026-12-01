import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { secureStorage } from "@sveltenative/swiftui/native";
import type { Track } from "./catalog";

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

export type Collection = "likes" | "history";
export const pageSize = 50;
const columns = "track_id, title, artist, duration, thumbnail";
type Row = Omit<Track, "id"> & { track_id: string; id?: number; played_at?: string };

export async function libraryPage(api: SupabaseClient, userId: string, collection: Collection, page: number, signal: AbortSignal) {
  const history = collection === "history";
  const query = api.from(collection)
    .select(history ? `${columns}, id, played_at` : columns)
    .eq("user_id", userId)
    .order(history ? "played_at" : "created_at", { ascending: false })
    .order(history ? "id" : "track_id", { ascending: !history });
  if (history) query.eq("skipped", false);
  const { data, error } = await query.range(page * pageSize, (page + 1) * pageSize - 1)
    .abortSignal(signal)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(error.message);
  return data.map(({ track_id, id, played_at, ...metadata }) => ({
    key: id ?? track_id, playedAt: played_at, track: { ...metadata, id: track_id },
  }));
}

export async function isLiked(api: SupabaseClient, userId: string, id: string, signal: AbortSignal) {
  const { data, error } = await api.from("likes").select("track_id")
    .eq("user_id", userId).eq("track_id", id).abortSignal(signal).maybeSingle();
  if (error) throw new Error(error.message);
  return !!data;
}

function trackRow(userId: string, track: Track) {
  return { user_id: userId, track_id: track.id, title: track.title, artist: track.artist ?? "",
    thumbnail: track.thumbnail, duration: Math.round(track.duration) };
}

export async function setLiked(api: SupabaseClient, userId: string, track: Track, liked: boolean) {
  const { error } = liked
    ? await api.from("likes").upsert(trackRow(userId, track), { onConflict: "user_id,track_id", ignoreDuplicates: true })
    : await api.from("likes").delete().eq("user_id", userId).eq("track_id", track.id);
  if (error) throw new Error(error.message);
}

export async function recordListen(api: SupabaseClient, userId: string, track: Track) {
  const { error } = await api.from("history").insert({ ...trackRow(userId, track), skipped: false });
  if (error) throw new Error(error.message);
}
