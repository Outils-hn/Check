import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db } from "@/lib/base";
import { useCompte } from "@/lib/compte";
import type { Astuce, AstuceSaisie } from "@/lib/astuces-liste";

// « Astuces AutoCAD » : astuces visibles par tout le bureau, avec une capture ou une courte video
// (table check_astuces et stockage « check-astuces », voir supabase/check-astuces.sql).
export const BUCKET_ASTUCES = "check-astuces";
export type { Astuce, AstuceSaisie } from "@/lib/astuces-liste";
export { filtrerAstuces, sujetsAstuces } from "@/lib/astuces-liste";

export function useAstuces() {
  const { valide, uid } = useCompte();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["check", "astuces"], enabled: valide, staleTime: 60_000, refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await db.from("check_astuces").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Astuce[];
    },
  });
  const run = async (p: Promise<{ error: { message?: string; code?: string } | null }>) => {
    const { error } = await p;
    await qc.invalidateQueries({ queryKey: ["check", "astuces"] });
    if (error) {
      toast.error(error.code === "42P01" ? "La page « Astuces AutoCAD » n'est pas encore activée dans la base (script SQL à lancer)." : /fetch|network|Load failed/i.test(error.message ?? "") ? "Base injoignable : rien n'a été enregistré." : "Refusé : " + (error.message ?? "erreur"));
      return false;
    }
    return true;
  };
  const nettoyer = (f: AstuceSaisie) => ({ titre: f.titre.trim(), commande: f.commande.trim(), detail: f.detail.trim(), sujet: f.sujet.trim() });
  return {
    astuces: q.data ?? [], chargement: q.isLoading, erreur: q.isError,
    /** Ajoute l'astuce ; le fichier (image ou video deja compresse) est envoye d'abord, puis retire si l'ajout echoue. */
    ajouter: async (f: AstuceSaisie, media?: { blob: Blob; type: "image" | "video"; ext: string }) => {
      let chemin: string | null = null;
      if (media) {
        chemin = `${uid}/${crypto.randomUUID()}.${media.ext}`;
        const { error } = await db.storage.from(BUCKET_ASTUCES).upload(chemin, media.blob, { contentType: media.blob.type });
        if (error) { toast.error("Le fichier n'a pas pu être envoyé : " + (error.message ?? "erreur")); return false; }
      }
      const ok = await run(db.from("check_astuces").insert({ ...nettoyer(f), auteur: uid, media: chemin, media_type: media?.type ?? null }));
      if (!ok && chemin) await db.storage.from(BUCKET_ASTUCES).remove([chemin]);
      return ok;
    },
    modifier: (id: string, f: AstuceSaisie) => run(db.from("check_astuces").update({ ...nettoyer(f), updated_at: new Date().toISOString() }).eq("id", id)),
    supprimer: async (a: Astuce) => {
      const ok = await run(db.from("check_astuces").delete().eq("id", a.id));
      if (ok && a.media) await db.storage.from(BUCKET_ASTUCES).remove([a.media]);
      return ok;
    },
  };
}

/** Liens temporaires (1 h) pour afficher les captures et videos. */
export function useUrlsAstuces(chemins: string[]) {
  const q = useQuery({
    queryKey: ["check", "astuces-media", ...chemins], enabled: chemins.length > 0, staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.storage.from(BUCKET_ASTUCES).createSignedUrls(chemins, 3600);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((d: { path: string; signedUrl: string }) => [d.path, d.signedUrl])) as Record<string, string>;
    },
  });
  return q.data ?? {};
}
