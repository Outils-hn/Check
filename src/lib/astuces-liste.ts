import { sansAccents } from "@/lib/notes";

// Partie sans reseau des astuces (types, recherche, sujets) : testable seule.
export type Astuce = {
  id: string; auteur: string; titre: string; commande: string; detail: string; sujet: string;
  media: string | null; media_type: "image" | "video" | null; created_at: string;
};
export type AstuceSaisie = { titre: string; commande: string; detail: string; sujet: string };

/** Recherche sans accents dans le titre, la commande, le detail et le sujet ; filtre par sujet ; plus recentes d'abord. */
export function filtrerAstuces(astuces: Astuce[], q: string, sujet = ""): Astuce[] {
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  const cle = sansAccents(sujet).trim();
  return astuces
    .filter((a) => !cle || sansAccents(a.sujet).trim() === cle)
    .filter((a) => { const t = sansAccents(`${a.titre} ${a.commande} ${a.detail} ${a.sujet}`); return mots.every((m) => t.includes(m)); })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Sujets distincts (sans tenir compte des accents ni de la casse) avec le nombre d'astuces, les plus fournis d'abord. */
export function sujetsAstuces(astuces: Astuce[]): { sujet: string; nb: number }[] {
  const m = new Map<string, { sujet: string; nb: number }>();
  for (const a of astuces) {
    const cle = sansAccents(a.sujet).trim();
    if (!cle) continue;
    const e = m.get(cle);
    if (e) e.nb++; else m.set(cle, { sujet: a.sujet.trim(), nb: 1 });
  }
  return [...m.values()].sort((a, b) => b.nb - a.nb || a.sujet.localeCompare(b.sujet, "fr"));
}
