import { describe, expect, it } from "vitest";
import { destDe, estRappel, etiquetteDest, filtrerDest, groupesAtelier, nbQuestionsAtelier, joursRetard, PERSO, aNettoyer, pourAujourdhui, projetDepuisTexte, type Projet, reponseDe, etatEcheance, filtrer, nomProjet, ordreApres, ordreAvant, ordreEnQueue, ordreEnTete, suivant, type Filtres, type Note } from "./notes";
import { filtrerAstuces, sujetsAstuces, type Astuce } from "./astuces-liste";
import { brouillonDe, chercherFiches, differences, morceaux, parTheme, type Info } from "./fiche-liste";
import { dimensionsVideo, gardeOriginale, vitesseVideo } from "./video";
import { choixParDefaut, exporter, lireAnciennes, planImport } from "./reprise";

const moi = "u-moi", autre = "u-marc";
const base = (p: Partial<Note>): Note => ({
  id: "x", projet_id: null, auteur: moi, pour: null, texte: "", statut: "todo", echeance: null, flash: false, archive: false,
  ordre: 0, images: [], reponse: null, regle_le: null, supprime_le: null, created_at: "2026-10-20T08:00:00Z", ...p,
});
const notes: Note[] = [
  base({ id: "a", texte: "Relancer Schüco pour l'imposte", projet_id: "p1", pour: moi, echeance: "2026-10-30", ordre: 2 }),
  base({ id: "b", texte: "Liste de fabrication indice B", projet_id: "p1", pour: autre, statut: "in_progress", ordre: 1, created_at: "2026-10-25T08:00:00Z" }),
  base({ id: "c", texte: "Rendez-vous garage", ordre: 3 }),
  base({ id: "d", texte: "Commande envoyée", projet_id: "p1", statut: "done", regle_le: "2026-10-01T08:00:00Z", ordre: 4 }),
  base({ id: "e", texte: "Archivée", archive: true }),
  base({ id: "f", texte: "Jetée", supprime_le: "2026-10-28T08:00:00Z" }),
];
const F: Filtres = { vue: "actives", projets: [], statut: "tous", q: "", tri: "manuel" };
const nomDe = (id: string | null) => (id === "p1" ? "24-118 · Les Pins" : "Perso");
const ids = (l: Note[]) => l.map((n) => n.id);

describe("filtres", () => {
  it("actives en ordre manuel, sans archivees ni corbeille", () => expect(ids(filtrer(notes, F, moi, nomDe))).toEqual(["b", "a", "c", "d"]));
  it("recherche sans accents, aussi dans le nom du projet", () => {
    expect(ids(filtrer(notes, { ...F, q: "schuco" }, moi, nomDe))).toEqual(["a"]);
    expect(ids(filtrer(notes, { ...F, q: "pins indice" }, moi, nomDe))).toEqual(["b"]);
  });
  it("recherche depuis « Actives » : porte aussi sur les archivees, jamais sur la corbeille", () => {
    expect(ids(filtrer(notes, { ...F, q: "archivee" }, moi, nomDe))).toEqual(["e"]);
    expect(ids(filtrer(notes, { ...F, q: "jetee" }, moi, nomDe))).toEqual([]);
  });
  it("recherche dans « Archivées » ou « Corbeille » : reste dans cette vue", () => {
    expect(ids(filtrer(notes, { ...F, vue: "archivees", q: "garage" }, moi, nomDe))).toEqual([]);
    expect(ids(filtrer(notes, { ...F, vue: "corbeille", q: "jetee" }, moi, nomDe))).toEqual(["f"]);
  });
  it("recherche par le nom de la personne a qui la note est confiee", () => {
    const nomPers = (id: string) => (id === autre ? "Marc" : null);
    expect(ids(filtrer(notes, { ...F, q: "marc" }, moi, nomDe, nomPers))).toEqual(["b"]);
  });
  it("filtre « Pour » = moi : les notes confiees a moi", () => {
    expect(ids(filtrer(notes, { ...F, pour: moi }, moi, nomDe))).toContain("a");
  });
  it("filtre Perso et projet", () => {
    expect(ids(filtrer(notes, { ...F, projets: [PERSO] }, moi, nomDe))).toEqual(["c"]);
    expect(ids(filtrer(notes, { ...F, projets: ["p1"], statut: "in_progress" }, moi, nomDe))).toEqual(["b"]);
  });
  it("archivees et corbeille", () => {
    expect(ids(filtrer(notes, { ...F, vue: "archivees" }, moi, nomDe))).toEqual(["e"]);
    expect(ids(filtrer(notes, { ...F, vue: "corbeille" }, moi, nomDe))).toEqual(["f"]);
  });
  it("tri par echeance : datees d'abord", () => expect(ids(filtrer(notes, { ...F, tri: "echeance" }, moi, nomDe))[0]).toBe("a"));
});

describe("outils", () => {
  it("statut suivant en boucle", () => { expect(suivant("todo")).toBe("in_progress"); expect(suivant("done")).toBe("todo"); });
  it("echeances", () => {
    const j = new Date("2026-10-29T10:00:00");
    expect(etatEcheance("2026-10-28", j)).toBe("retard");
    expect(etatEcheance("2026-10-31", j)).toBe("proche");
    expect(etatEcheance("2026-11-10", j)).toBe("ok");
    expect(etatEcheance(null, j)).toBe("aucune");
  });
  it("ordre : en tete et entre deux notes", () => {
    expect(ordreEnTete(notes)).toBe(-1);
    const l = filtrer(notes, F, moi, nomDe); // b(1) a(2) c(3) d(4)
    expect(ordreAvant(l, "c", "d")).toBe(2.5);
    expect(ordreAvant(l, "b", "c")).toBe(0);
  });
  it("nettoyer : reglees depuis plus de 7 jours", () => expect(ids(aNettoyer(notes, Date.parse("2026-10-29T00:00:00Z")))).toEqual(["d"]));
  it("nom de projet", () => {
    expect(nomProjet({ id: "p", nom: "Les Pins", numero: "24-118", cree_par: null, archive: false })).toBe("24-118 · Les Pins");
    expect(nomProjet(null)).toBe("Perso");
  });
});

describe("reprise et sauvegarde", () => {
  const ancien = JSON.stringify([
    { id: "1", text: "Vérifier ancrages", category: "Chantier 1", status: "done", dueDate: "2026-10-27", createdAt: 1761000000000, completedAt: 1761100000000, archived: false, flash: true },
    { id: "2", text: "Garage", category: "Perso", status: "bizarre", dueDate: "demain", createdAt: 1761000000000 },
    { id: "3", text: "   " },
  ]);
  it("lit les notes de l'ancienne version", () => {
    const a = lireAnciennes(ancien);
    expect(a.categories).toEqual(["Chantier 1", "Perso"]);
    expect(a.notes).toHaveLength(2);
    expect(a.notes[0]).toMatchObject({ projet: "Chantier 1", statut: "done", echeance: "2026-10-27", flash: true });
    expect(a.notes[1]).toMatchObject({ statut: "todo", echeance: null });
    expect(lireAnciennes("pas du json").notes).toEqual([]);
  });
  it("« Perso » reste perso, le reste devient projet", () => {
    expect(choixParDefaut(["Chantier 1", "Perso"])).toEqual({ "Chantier 1": { mode: "projet", nom: "Chantier 1" }, Perso: { mode: "perso" } });
  });
  it("import fusionne : rien d'ecrase, pas de doublon", () => {
    const s = JSON.parse(JSON.stringify(exporter([{ id: "p1", nom: "Les Pins", numero: "24-118", cree_par: moi, archive: false }], notes)));
    expect(s.notes.some((n: { texte: string }) => n.texte === "Jetée")).toBe(false);
    expect(planImport(s, notes).notes).toHaveLength(0);
    const p = planImport(s, []);
    expect(p.notes).toHaveLength(5);
    expect(p.projets).toEqual(["Les Pins"]);
    expect(planImport({ notes: JSON.parse(ancien) }, []).notes).toHaveLength(2);
    expect(planImport({ app: "masse" }, []).erreur).toMatch(/pas une sauvegarde Check/);
  });

  it("reponse : visible seulement si la note est reglee, cherchable, filtre « Avec reponse »", () => {
    const l: Note[] = [
      base({ id: "r1", texte: "Quel joint pour la jonction ?", statut: "done", reponse: "Sikaflex, voir fiche Index", projet_id: "p1" }),
      base({ id: "r2", texte: "Autre question", statut: "done" }),
      base({ id: "r3", texte: "Rouverte", statut: "todo", reponse: "ancienne reponse" }),
    ];
    expect(reponseDe(l[0])).toBe("Sikaflex, voir fiche Index");
    expect(reponseDe(l[2])).toBe("");
    expect(ids(filtrer(l, { ...F, q: "sikaflex" }, moi, nomDe))).toEqual(["r1"]);
    expect(ids(filtrer(l, { ...F, q: "ancienne" }, moi, nomDe))).toEqual([]);
    expect(ids(filtrer(l, { ...F, avecReponse: true }, moi, nomDe))).toEqual(["r1"]);
  });
});

describe("notes a traiter (titre de l'onglet)", () => {
  it("en retard, du jour ou confiee a moi ; jamais reglee", () => {
    expect(pourAujourdhui(base({ echeance: "2026-10-30" }), moi, "2026-11-01")).toBe(true);
    expect(pourAujourdhui(base({ echeance: "2026-11-01" }), moi, "2026-11-01")).toBe(true);
    expect(pourAujourdhui(base({ echeance: "2026-11-02" }), moi, "2026-11-01")).toBe(false);
    expect(pourAujourdhui(base({ pour: moi }), moi, "2026-11-01")).toBe(true);
    expect(pourAujourdhui(base({ pour: autre }), moi, "2026-11-01")).toBe(false);
    expect(pourAujourdhui(base({ pour: moi, statut: "done", echeance: "2026-10-01" }), moi, "2026-11-01")).toBe(false);
  });
});

describe("#projet dans le texte", () => {
  const ps: Projet[] = [
    { id: "p1", nom: "Résidence Les Pins", numero: "24-118", cree_par: null, archive: false },
    { id: "p2", nom: "Gare Cornavin", numero: "", cree_par: null, archive: false },
  ];
  it("par numero, par mot du nom, sans accents ; le tag disparait", () => {
    expect(projetDepuisTexte("Relancer Schüco #24-118", ps)).toEqual({ texte: "Relancer Schüco", projetId: "p1" });
    expect(projetDepuisTexte("#cornavin vérifier cotes", ps)).toEqual({ texte: "vérifier cotes", projetId: "p2" });
    expect(projetDepuisTexte("Appeler #residence", ps).projetId).toBe("p1");
  });
  it("tag inconnu : texte inchange", () => expect(projetDepuisTexte("Faire #truc", ps)).toEqual({ texte: "Faire #truc", projetId: null }));
});

describe("PDF : retards", () => {
  it("compte les jours de retard", () => {
    expect(joursRetard("2026-11-05", "2026-11-10")).toBe(5);
    expect(joursRetard("2026-11-10", "2026-11-10")).toBe(0);
    expect(joursRetard(null, "2026-11-10")).toBe(0);
  });
});

describe("atelier / montage", () => {
  const q = (p: Partial<Note>) => base({ projet_id: "p1", atelier: true, ...p });
  const liste: Note[] = [
    q({ id: "q1", texte: "Quel jeu sous la lisse ?", tache: "1234", created_at: "2026-11-02T08:00:00Z" }),
    q({ id: "q2", texte: "Cale de 3 ou de 5 ?", tache: "1234", created_at: "2026-11-01T08:00:00Z" }),
    q({ id: "q3", texte: "Fixation arrière", tache: "1234", statut: "done", reponse: "M8" }),
    q({ id: "q4", texte: "Tâche réglée", tache: "99", statut: "done" }),
    q({ id: "q5", texte: "Autre tâche", tache: "200" }),
    q({ id: "q6", texte: "Jetée", tache: "1234", supprime_le: "2026-11-05T08:00:00Z" }),
    q({ id: "q7", texte: "Archivée", tache: "1234", archive: true }),
    base({ id: "q8", texte: "Note normale", projet_id: "p1" }),
    base({ id: "q9", texte: "Perso", atelier: true, tache: "1" }),
  ];
  it("regroupe par tache, questions les plus anciennes d'abord, taches a traiter en premier", () => {
    const g = groupesAtelier(liste, nomDe);
    expect(g.map((x) => x.tache)).toEqual(["200", "1234", "99"]);
    expect(ids(g[1].enAttente)).toEqual(["q2", "q1"]);
    expect(ids(g[1].reglees)).toEqual(["q3"]);
  });
  it("ignore corbeille, archives, notes normales et perso", () => expect(groupesAtelier(liste, nomDe).flatMap((x) => [...x.enAttente, ...x.reglees]).length).toBe(5));
  it("tache en minuscules et sans accents = meme tache", () => {
    const g = groupesAtelier([q({ id: "a", tache: "Façade A" }), q({ id: "b", tache: "facade a" })], nomDe);
    expect(g.length).toBe(1);
  });
  it("les questions n'apparaissent dans aucune liste de notes, ni dans « Nettoyer »", () => {
    const toutes = [...liste, q({ id: "q10", statut: "done", tache: "5", regle_le: "2026-10-01T08:00:00Z" })];
    for (const vue of ["actives", "archivees", "corbeille"] as const) expect(ids(filtrer(toutes, { ...F, vue }, moi, nomDe)).filter((i) => i.startsWith("q") && i !== "q8")).toEqual([]);
    expect(ids(aNettoyer(toutes))).toEqual([]);
  });
  it("reprend le nom de la tache depuis ses questions", () => {
    const g = groupesAtelier([q({ id: "n1", tache: "7" }), q({ id: "n2", tache: "7", tache_nom: "Façade nord" })], nomDe);
    expect(g.length).toBe(1);
    expect(g[0].nom).toBe("Façade nord");
  });
  it("destinataire : atelier par defaut, tri par destinataire, filtre", () => {
    const l = [q({ id: "f", tache: "9", destinataire: "fournisseur", fournisseur: "Schüco", created_at: "2026-11-01T08:00:00Z" }), q({ id: "m", tache: "9", destinataire: "montage", created_at: "2026-11-02T08:00:00Z" }), q({ id: "a", tache: "9", created_at: "2026-11-03T08:00:00Z" })];
    expect(destDe(l[2])).toBe("atelier");
    expect(etiquetteDest(l[0])).toBe("Fournisseur · Schüco");
    const g = groupesAtelier(l, nomDe);
    expect(ids(g[0].enAttente)).toEqual(["a", "m", "f"]);
    expect(ids(filtrerDest(g, "fournisseur")[0].enAttente)).toEqual(["f"]);
    expect(filtrerDest(g, "tous")).toBe(g);
    expect(filtrerDest(g, [])).toBe(g);
    expect(ids(filtrerDest(g, ["atelier", "montage"])[0].enAttente)).toEqual(["a", "m"]);
  });
  it("ordre choisi a la main d'abord, nouvelles questions en fin de liste", () => {
    const l = [q({ id: "a", tache: "5", ordre: 3 }), q({ id: "b", tache: "5", ordre: 1 }), q({ id: "c", tache: "5", ordre: 2 })];
    expect(ids(groupesAtelier(l, nomDe)[0].enAttente)).toEqual(["b", "c", "a"]);
    expect(ordreEnQueue(l)).toBe(4);
    expect(ordreEnQueue([])).toBe(0);
    const g = groupesAtelier(l, nomDe)[0].enAttente;
    expect(ordreApres(g, "c", "b")).toBe(3 + 1 > 3 ? (2 + 3) / 2 : 0);
    expect(ordreApres(g, "a", "b")).toBe(4);
  });
  it("compte les questions sans reponse", () => expect(nbQuestionsAtelier(liste)).toBe(3));
  it("rappel : reconnu, passe après les questions, filtrable", () => {
    const l = [q({ id: "r", tache: "7", destinataire: "rappel", ordre: 1 }), q({ id: "a", tache: "7", destinataire: "atelier", ordre: 1 }), q({ id: "f", tache: "7", destinataire: "fournisseur", ordre: 1 })];
    expect(destDe(l[0])).toBe("rappel");
    expect(estRappel(l[0])).toBe(true);
    expect(estRappel(l[1])).toBe(false);
    expect(etiquetteDest(l[0])).toBe("Rappel");
    const g = groupesAtelier(l, nomDe);
    expect(ids(g[0].enAttente)).toEqual(["a", "f", "r"]);
    expect(ids(filtrerDest(g, "rappel")[0].enAttente)).toEqual(["r"]);
    expect(nbQuestionsAtelier(l)).toBe(3);
  });

  it("filtre « Pour » : un compte, ou un nom libre sans tenir compte des accents", () => {
    const l: Note[] = [
      base({ id: "a", texte: "pour Alice", pour: "u-alice", projet_id: "p1" }),
      base({ id: "m", texte: "pour Marc", pour_nom: "Marc Dupont", projet_id: "p1" }),
      base({ id: "n", texte: "pour personne", projet_id: "p1" }),
    ];
    expect(ids(filtrer(l, { ...F, pour: "u-alice" }, moi, nomDe))).toEqual(["a"]);
    expect(ids(filtrer(l, { ...F, pour: "nom:marc dupont" }, moi, nomDe))).toEqual(["m"]);
    expect(ids(filtrer(l, { ...F, pour: "" }, moi, nomDe)).sort()).toEqual(["a", "m", "n"]);
  });
});

import { couleurSujet } from "./couleurs";
it("couleurSujet : meme couleur sans accents ni casse, rien si vide", () => {
  expect(couleurSujet("Étanchéité")).toEqual(couleurSujet("  etancheite "));
  expect(couleurSujet("")).toBeNull();
  expect(couleurSujet("Soudure")?.badge).toBeTruthy();
});

describe("astuces AutoCAD", () => {
  const a = (id: string, titre: string, commande: string, sujet: string, jour: string): Astuce => ({ id, auteur: "u", titre, commande, detail: "", sujet, media: null, media_type: null, created_at: `2026-12-${jour}T08:00:00Z` });
  const liste = [a("1", "Supprimer les doublons", "OVERKILL", "Nettoyage", "10"), a("2", "Sélectionner les semblables", "SELECTSIMILAR", "Sélection", "12"), a("3", "Alléger le fichier", "PURGE", "nettoyage", "15"), a("4", "Dessiner en 1:1", "", "", "11")];
  it("cherche aussi dans la commande, sans accents, plus recentes d'abord", () => {
    expect(filtrerAstuces(liste, "overkill").map((x) => x.id)).toEqual(["1"]);
    expect(filtrerAstuces(liste, "selectionner").map((x) => x.id)).toEqual(["2"]);
    expect(filtrerAstuces(liste, "").map((x) => x.id)).toEqual(["3", "2", "4", "1"]);
  });
  it("filtre par sujet sans tenir compte de la casse", () => {
    expect(filtrerAstuces(liste, "", "Nettoyage").map((x) => x.id)).toEqual(["3", "1"]);
  });
  it("compte les sujets (regroupes sans casse, astuces sans sujet ignorees)", () => {
    expect(sujetsAstuces(liste)).toEqual([{ sujet: "Nettoyage", nb: 2 }, { sujet: "Sélection", nb: 1 }]);
  });
  it("accelere seulement les videos de plus de 20 s", () => {
    expect([vitesseVideo(12), vitesseVideo(20), vitesseVideo(30), vitesseVideo(60)]).toEqual([1, 1, 1.5, 3]);
  });
  it("garde la video d'origine si elle est courte, legere et lisible", () => {
    expect(gardeOriginale("video/mp4", 8_000_000, 15)).toBe(true);
    expect([gardeOriginale("video/mp4", 8_000_000, 25), gardeOriginale("video/mp4", 20_000_000, 10), gardeOriginale("video/quicktime", 1_000, 5)]).toEqual([false, false, false]);
  });
  it("redimensionne la video : 1920 px au plus, dimensions paires, jamais agrandie", () => {
    expect(dimensionsVideo(2560, 1440)).toEqual({ w: 1920, h: 1080 });
    expect(dimensionsVideo(600, 401)).toEqual({ w: 600, h: 402 });
    expect(dimensionsVideo(2160, 3840)).toEqual({ w: 1080, h: 1920 });
  });
});

describe("fiche projet", () => {
  const i = (id: string, groupe: Info["groupe"], theme: string, libelle: string, valeur: string, ordre: number): Info => ({ id, projet_id: "p", groupe, theme, libelle, valeur, ordre, modifie_par: "u", updated_at: "2026-12-23T08:00:00Z" });
  const infos = [i("a", "chantier", "", "Adresse", "Rue de l'Exemple 12", 1), i("b", "technique", "Finitions", "Teinte", "RAL 7016", 2), i("c", "technique", "Isolation", "Isolant", "160 mm", 3), i("d", "technique", "Finitions", "Joint", "10 mm", 4)];
  it("regroupe par theme, dans l'ordre d'ajout", () => {
    expect(parTheme(infos, "technique").map((t) => [t.theme, t.infos.map((x) => x.id)])).toEqual([["Finitions", ["b", "d"]], ["Isolation", ["c"]]]);
  });
  it("rien de modifie : rien a enregistrer (les lignes proposees vides sont ignorees)", () => {
    expect(differences(infos, brouillonDe(infos))).toEqual({ ajouts: [], modifs: [], suppressions: [] });
  });
  it("renommer un theme change toutes ses lignes ; vider une valeur supprime la ligne ; remplir une proposition l'ajoute", () => {
    const b = brouillonDe(infos);
    b.themes = b.themes.map((t) => (t.nom === "Finitions" ? { ...t, nom: "Couleurs" } : t));
    b.lignes = b.lignes.map((l) => (l.id === "a" ? { ...l, valeur: "  " } : l.libelle === "Accès" ? { ...l, valeur: "Par la cour" } : l));
    const d = differences(infos, b);
    expect(d.modifs).toEqual([{ id: "b", c: { theme: "Couleurs" } }, { id: "d", c: { theme: "Couleurs" } }]);
    expect(d.suppressions).toEqual(["a"]);
    expect(d.ajouts).toEqual([{ groupe: "chantier", theme: "", libelle: "Accès", valeur: "Par la cour", ordre: 5 }]);
  });
  it("fiche technique liee : enregistree, puis retiree ; rien d'ecrit si elle ne change pas", () => {
    const b = brouillonDe(infos);
    b.lignes = b.lignes.map((l) => (l.id === "c" ? { ...l, fiche: { id: "x1", nom: "Laine X" } } : l));
    expect(differences(infos, b).modifs).toEqual([{ id: "c", c: { fiche_id: "x1", fiche_nom: "Laine X" } }]);
    const liees = infos.map((x) => (x.id === "c" ? { ...x, fiche_id: "x1", fiche_nom: "Laine X" } : x));
    expect(differences(liees, brouillonDe(liees)).modifs).toEqual([]);
    const b2 = brouillonDe(liees);
    b2.lignes = b2.lignes.map((l) => ({ ...l, fiche: null }));
    expect(differences(liees, b2).modifs).toEqual([{ id: "c", c: { fiche_id: null, fiche_nom: null } }]);
    expect(chercherFiches([{ id: "1", name: "Membrane EPDM", supplier: "Würth", category: "Étanchéité" }], "etancheite epdm")).toHaveLength(1);
  });
  it("liens : adresse, telephone et e-mail, jamais dans les choix techniques", () => {
    expect(morceaux(infos[0])[0].href).toContain("google.com/maps");
    expect(morceaux({ groupe: "contacts", libelle: "Montage", valeur: "Marc · 079 123 45 67" })).toEqual([{ texte: "Marc · " }, { texte: "079 123 45 67", href: "tel:0791234567" }]);
    expect(morceaux({ groupe: "contacts", libelle: "", valeur: "+41 79 123 45 67 / a.b@exemple.ch" }).map((m) => m.href)).toEqual(["tel:+41791234567", undefined, "mailto:a.b@exemple.ch"]);
    expect(morceaux({ groupe: "technique", libelle: "Ref", valeur: "079 123 45 67" })[0].href).toBeUndefined();
  });
});
