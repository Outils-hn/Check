import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { INDEX_URL, db } from "@/lib/base";
import { useCompte } from "@/lib/compte";
import { differences } from "@/lib/fiche-liste";
import type { Brouillon, FicheIndex, Info } from "@/lib/fiche-liste";

type Erreur = { message?: string; code?: string };
/** Table absente : le script supabase/check-infos.sql n'a pas encore ete lance. */
const tableAbsente = (e: unknown) => ["42P01", "PGRST205"].includes((e as Erreur | null)?.code ?? "");

/** « Fiche projet » : infos essentielles d'un projet, partagees avec son equipe (table check_infos). */
export function useFiche(projetId: string) {
  const { valide, uid } = useCompte();
  const qc = useQueryClient();
  const cle = ["check", "infos", projetId];
  const q = useQuery({
    queryKey: cle, enabled: valide, staleTime: 30_000, refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await db.from("check_infos").select("*").eq("projet_id", projetId);
      if (error) throw error;
      return (data ?? []) as Info[];
    },
  });
  /** Enregistre les differences avec la fiche telle qu'elle etait a l'ouverture de la modification. */
  const enregistrer = async (avant: Info[], b: Brouillon) => {
    const { ajouts, modifs, suppressions } = differences(avant, b);
    const maintenant = new Date().toISOString();
    const envois: PromiseLike<{ error: Erreur | null }>[] = modifs.map((m) => db.from("check_infos").update({ ...m.c, modifie_par: uid, updated_at: maintenant }).eq("id", m.id));
    if (ajouts.length) envois.push(db.from("check_infos").insert(ajouts.map((a) => ({ ...a, projet_id: projetId, modifie_par: uid, updated_at: maintenant }))));
    for (const id of suppressions) envois.push(db.from("check_infos").delete().eq("id", id));
    const error = (await Promise.all(envois)).find((r) => r.error)?.error;
    await qc.invalidateQueries({ queryKey: cle });
    if (error) { toast.error(error.code === "PGRST204" ? "Pour lier une fiche technique, il faut d'abord lancer le script SQL des fiches liées dans Supabase." : /fetch|network|Load failed/i.test(error.message ?? "") ? "Base injoignable : la fiche n'est pas enregistrée." : "Refusé : " + (error.message ?? "erreur")); return false; }
    return true;
  };
  return { infos: q.data ?? [], chargement: q.isLoading, erreur: q.isError, absente: tableAbsente(q.error), enregistrer };
}

export const lienFiche = (id: string) => `${INDEX_URL}/?fiche=${encodeURIComponent(id)}`;

/** Fiches techniques d'Index (meme base, memes comptes) : lues seulement quand on ouvre la recherche. */
export function useFichesIndex(actif: boolean) {
  const q = useQuery({
    queryKey: ["index", "fiches"], enabled: actif, staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.from("products").select("id,name,supplier,category,deleted_at").is("deleted_at", null).order("name");
      if (error) throw error;
      return (data ?? []) as FicheIndex[];
    },
  });
  return { fiches: q.data ?? [], chargement: q.isLoading, erreur: q.isError };
}
