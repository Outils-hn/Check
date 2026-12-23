// Fiche projet, partie sans reseau : regroupement, brouillon de modification, differences a enregistrer, liens.
import { sansAccents } from "@/lib/notes";

export type Groupe = "chantier" | "contacts" | "technique";
export type Info = {
  id: string; projet_id: string; groupe: Groupe; theme: string; libelle: string; valeur: string;
  ordre: number; modifie_par: string | null; updated_at: string;
  /** Fiche technique d'Index liee (absentes tant que la base n'a pas les colonnes). */
  fiche_id?: string | null; fiche_nom?: string | null;
};
export type FicheIndex = { id: string; name: string; supplier: string; category: string };
export type FicheRef = { id: string; nom: string };

/** Recherche mot par mot, sans accents, dans le nom, le fournisseur et la categorie. */
export function chercherFiches(fiches: FicheIndex[], q: string, max = 8): FicheIndex[] {
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  return fiches.filter((f) => { const t = sansAccents(`${f.name} ${f.supplier} ${f.category}`); return mots.every((m) => t.includes(m)); }).slice(0, max);
}

export const TITRES: Record<Groupe, string> = { chantier: "Chantier", contacts: "Contacts", technique: "Choix techniques" };
export const VALEUR_MAX = 150;

/** Lignes proposees (vides) en modification : elles ne sont enregistrees que si on les remplit. */
const PROPOSEES: { groupe: Groupe; theme: string; libelle: string }[] = [
  { groupe: "chantier", theme: "", libelle: "Adresse" }, { groupe: "chantier", theme: "", libelle: "Accès" }, { groupe: "chantier", theme: "", libelle: "Pose" },
  { groupe: "contacts", theme: "", libelle: "Resp. montage" }, { groupe: "contacts", theme: "", libelle: "Chef de projet" }, { groupe: "contacts", theme: "", libelle: "Architecte" },
  { groupe: "technique", theme: "Isolation", libelle: "Isolant" }, { groupe: "technique", theme: "Fixations", libelle: "Visserie" },
  { groupe: "technique", theme: "Finitions", libelle: "Teinte" }, { groupe: "technique", theme: "Étanchéité", libelle: "Membrane" },
];

const parOrdre = (a: Info, b: Info) => a.ordre - b.ordre || a.id.localeCompare(b.id);

/** Infos d'un groupe, par theme, dans l'ordre d'ajout. */
export function parTheme(infos: Info[], groupe: Groupe): { theme: string; infos: Info[] }[] {
  const m = new Map<string, Info[]>();
  for (const i of infos.filter((x) => x.groupe === groupe).sort(parOrdre)) m.set(i.theme, [...(m.get(i.theme) ?? []), i]);
  return [...m].map(([theme, l]) => ({ theme, infos: l }));
}

/** Derniere info modifiee : sert a dater la fiche. */
export const derniere = (infos: Info[]): Info | null => infos.reduce<Info | null>((d, i) => (!d || i.updated_at > d.updated_at ? i : d), null);

export type Ligne = { cle: string; id: string | null; groupe: Groupe; theme: string; libelle: string; valeur: string; fiche?: FicheRef | null };
/** « theme » d'une ligne = cle du theme ici, pour pouvoir le renommer d'un coup. */
export type Brouillon = { lignes: Ligne[]; themes: { cle: string; nom: string }[] };

export function brouillonDe(infos: Info[]): Brouillon {
  const themes = parTheme(infos, "technique").map((t) => ({ cle: `t:${t.theme}`, nom: t.theme }));
  const lignes: Ligne[] = [...infos].sort(parOrdre).map((i) => ({ cle: i.id, id: i.id, groupe: i.groupe, theme: i.groupe === "technique" ? `t:${i.theme}` : "", libelle: i.libelle, valeur: i.valeur, fiche: i.fiche_id ? { id: i.fiche_id, nom: i.fiche_nom ?? "" } : null }));
  for (const p of PROPOSEES) {
    if (p.groupe === "technique") {
      // Un theme deja rempli n'a pas besoin de proposition
      if (themes.some((t) => t.nom === p.theme)) continue;
      themes.push({ cle: `t:${p.theme}`, nom: p.theme });
      lignes.push({ cle: `p:${p.theme}`, id: null, groupe: p.groupe, theme: `t:${p.theme}`, libelle: p.libelle, valeur: "" });
    } else if (!lignes.some((l) => l.groupe === p.groupe && l.libelle === p.libelle)) {
      lignes.push({ cle: `p:${p.libelle}`, id: null, groupe: p.groupe, theme: "", libelle: p.libelle, valeur: "" });
    }
  }
  return { lignes, themes };
}

type Contenu = Pick<Info, "groupe" | "theme" | "libelle" | "valeur" | "fiche_id" | "fiche_nom">;
/** Ce qui a vraiment change : on n'ecrit que ca, pour ne pas ecraser ce qu'un collegue modifie en meme temps. */
export function differences(infos: Info[], b: Brouillon): { ajouts: (Contenu & { ordre: number })[]; modifs: { id: string; c: Partial<Contenu> }[]; suppressions: string[] } {
  const nomTheme = new Map(b.themes.map((t) => [t.cle, t.nom.trim()]));
  let ordre = Math.max(0, ...infos.map((i) => i.ordre));
  const ajouts: (Contenu & { ordre: number })[] = [], modifs: { id: string; c: Partial<Contenu> }[] = [];
  const gardees = new Set<string>();
  for (const l of b.lignes) {
    const valeur = l.valeur.trim(), libelle = l.libelle.trim(), theme = l.theme ? nomTheme.get(l.theme) ?? "" : "";
    if (!valeur) continue; // ligne videe = supprimee ; proposition non remplie = ignoree
    if (!l.id) { ajouts.push({ groupe: l.groupe, theme, libelle, valeur, ordre: ++ordre, ...(l.fiche ? { fiche_id: l.fiche.id, fiche_nom: l.fiche.nom } : {}) }); continue; }
    gardees.add(l.id);
    const avant = infos.find((i) => i.id === l.id);
    if (!avant) continue;
    const c: Partial<Contenu> = {};
    if (avant.valeur !== valeur) c.valeur = valeur;
    if (avant.libelle !== libelle) c.libelle = libelle;
    if (avant.theme !== theme) c.theme = theme;
    if ((avant.fiche_id ?? null) !== (l.fiche?.id ?? null)) { c.fiche_id = l.fiche?.id ?? null; c.fiche_nom = l.fiche?.nom ?? null; }
    if (Object.keys(c).length) modifs.push({ id: l.id, c });
  }
  return { ajouts, modifs, suppressions: infos.filter((i) => !gardees.has(i.id)).map((i) => i.id) };
}

/** Decoupe une valeur en morceaux, avec lien : adresse -> carte, telephone -> appel, e-mail -> message. */
export function morceaux(i: Pick<Info, "groupe" | "libelle" | "valeur">): { texte: string; href?: string }[] {
  if (i.groupe === "chantier" && /adresse/i.test(i.libelle)) return [{ texte: i.valeur, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(i.valeur)}` }];
  if (i.groupe !== "contacts") return [{ texte: i.valeur }];
  const res: { texte: string; href?: string }[] = [];
  let fin = 0;
  for (const m of i.valeur.matchAll(/[^\s@,;()]+@[^\s@,;()]+\.[a-z]{2,}|(?:\+|\b0)\d(?:[\s./'-]?\d){7,13}/gi)) {
    if (m.index > fin) res.push({ texte: i.valeur.slice(fin, m.index) });
    res.push({ texte: m[0], href: m[0].includes("@") ? `mailto:${m[0]}` : `tel:${m[0].replace(/[^\d+]/g, "")}` });
    fin = m.index + m[0].length;
  }
  if (fin < i.valeur.length) res.push({ texte: i.valeur.slice(fin) });
  return res;
}
