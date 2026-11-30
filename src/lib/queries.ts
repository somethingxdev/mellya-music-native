import { focusManager, onlineManager, QueryClient, queryOptions } from "@tanstack/svelte-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { connectQueryManagers } from "swiftui-svelte/query";
import { getCatalogPage, type CatalogItem } from "./catalog";

connectQueryManagers({ focusManager, onlineManager });

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15 * 60_000,
      gcTime: 30 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

export function catalogPageQuery(api: SupabaseClient | null, item: CatalogItem) {
  return queryOptions({
    queryKey: ["catalogPage", item.kind, item.id],
    queryFn: ({ signal }) => getCatalogPage(api, item, signal),
  });
}
