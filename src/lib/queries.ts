import { focusManager, infiniteQueryOptions, onlineManager, QueryClient, queryOptions } from "@tanstack/svelte-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { connectQueryManagers } from "@sveltenative/swiftui/query";
import { getCatalogPage, type CatalogItem } from "./catalog";
import { libraryPage, pageSize, type Collection } from "./library";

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

export function libraryPageOptions(api: SupabaseClient | null, id: string | undefined, table: Collection) {
  return infiniteQueryOptions({
    queryKey: [table, id], enabled: !!api && !!id, initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => libraryPage(api!, id!, table, pageParam, signal),
    getNextPageParam: (last, _pages, page) => last.length === pageSize ? page + 1 : undefined,
  });
}
