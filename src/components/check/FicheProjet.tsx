import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, FilePlus2, FileText, Pencil, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { lienFiche, useFiche, useFichesIndex } from "@/lib/fiche";
import { TITRES, VALEUR_MAX, brouillonDe, chercherFiches, derniere, morceaux, parTheme } from "@/lib/fiche-liste";
import type { Brouillon, FicheRef, Groupe, Info, Ligne } from "@/lib/fiche-liste";
import type { Compte } from "@/lib/notes";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "short", year: "numeric" });
const CLE = "check:fiche-repliee";
const HAUTEUR_MAX = 420; // px : au-dela, « Tout afficher » pour garder les notes visibles

/** Case du tableau de modification (16 px au telephone : evite le zoom automatique de l'iPhone). */
const CASE = "h-11 min-w-0 rounded-none bg-transparent px-3 text-base outline-none placeholder:font-normal placeholder:text-muted-foreground/70 focus:bg-background focus:shadow-[inset_0_0_0_2px_var(--app)] md:h-10 md:text-sm";

function Valeur({ i }: { i: Info }) {
  return <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{morceaux(i).map((m, k) => m.href
    ? <a key={k} href={m.href} target={m.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="text-[var(--app-ink)] underline-offset-2 hover:underline">{m.texte}</a>
    : <Fragment key={k}>{m.texte}</Fragment>)}
    {i.fiche_id && <a href={lienFiche(i.fiche_id)} target="_blank" rel="noreferrer" title={`Fiche technique : ${i.fiche_nom || "ouvrir dans Index"}`} aria-label={`Ouvrir la fiche technique ${i.fiche_nom ?? ""}`}
      className="ml-1.5 inline-flex rounded p-0.5 align-[-3px] text-[var(--app-ink)] hover:bg-muted max-md:p-2"><FileText className="size-4" aria-hidden="true" /></a>}</span>;
}

/** Petite icone de fin de ligne : lie (ou retire) une fiche technique d'Index. */
function LierFiche({ libelle, fiche, onChange }: { libelle: string; fiche: FicheRef | null; onChange: (f: FicheRef | null) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const { fiches, chargement, erreur } = useFichesIndex(ouvert);
  const res = chercherFiches(fiches, q);
  const choisir = (f: FicheRef | null) => { onChange(f); setOuvert(false); setQ(""); };
  return (
    <Popover open={ouvert} onOpenChange={setOuvert}>
      <PopoverTrigger asChild>
        <button type="button" title={fiche ? `Fiche liée : ${fiche.nom}` : "Lier une fiche technique d'Index"} aria-label={`${fiche ? "Changer" : "Lier"} la fiche technique de « ${libelle || "cette ligne"} »`}
          className={cn("inline-flex w-10 shrink-0 items-center justify-center hover:bg-muted md:w-9", fiche ? "text-[var(--app-ink)]" : "text-muted-foreground/70 hover:text-foreground")}>
          {fiche ? <FileText className="size-4" aria-hidden="true" /> : <FilePlus2 className="size-4" aria-hidden="true" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={16} className="w-80 p-2">
        {fiche && (
          <div className="mb-2 flex items-center gap-2 border-b border-border px-1 pb-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{fiche.nom}</span>
            <button type="button" className="shrink-0 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => choisir(null)}>Retirer le lien</button>
          </div>
        )}
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher dans Index…" aria-label="Rechercher une fiche dans Index"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (res[0]) choisir({ id: res[0].id, nom: res[0].name }); } }}
          className="mb-1 h-10 w-full rounded-md border border-border bg-background px-2.5 text-base outline-none focus:border-foreground md:h-9 md:text-sm" />
        {erreur ? <p className="px-1 py-2 text-xs text-muted-foreground">Index injoignable pour le moment.</p>
          : chargement ? <p className="px-1 py-2 text-xs text-muted-foreground">Chargement…</p>
          : !res.length ? <p className="px-1 py-2 text-xs text-muted-foreground">Aucune fiche trouvée.</p>
          : <ul className="max-h-64 overflow-y-auto">{res.map((f) => (
              <li key={f.id}><button type="button" onClick={() => choisir({ id: f.id, nom: f.name })} className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted">
                <span className="block truncate">{f.name}</span><span className="block truncate text-xs text-muted-foreground">{[f.supplier, f.category].filter(Boolean).join(" · ")}</span>
              </button></li>))}</ul>}
      </PopoverContent>
    </Popover>
  );
}

/** « Fiche projet » en haut des notes d'un projet : chantier, contacts, choix techniques par theme. */
export function FicheProjet({ projetId, nom, comptes, telephone }: { projetId: string; nom: string; comptes: Compte[]; telephone: boolean }) {
  const { infos, chargement, erreur, absente, enregistrer } = useFiche(projetId);
  // Repliee ou non : retenu sur cet appareil ; au telephone, repliee par defaut (les notes d'abord)
  const [repliee, setRepliee] = useState(() => { try { const v = localStorage.getItem(CLE); return v ? v === "1" : telephone; } catch { return telephone; } });
  const [edition, setEdition] = useState<{ avant: Info[]; b: Brouillon } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [toutVoir, setToutVoir] = useState(false);
  const [deborde, setDeborde] = useState(false);
  const corps = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const e = corps.current;
    if (!e) return;
    const o = new ResizeObserver(() => setDeborde(e.offsetHeight > HAUTEUR_MAX + 24));
    o.observe(e);
    return () => o.disconnect();
  }, [repliee, edition, infos.length]);

  const nomDe = (id: string | null) => comptes.find((c) => c.id === id)?.nom ?? "un collègue";
  const signature = (i: Info) => `Modifié par ${nomDe(i.modifie_par)}, ${fmtDate(i.updated_at)}`;
  const basculer = () => { setRepliee((r) => { try { localStorage.setItem(CLE, r ? "0" : "1"); } catch { /* stockage bloque */ } return !r; }); };
  const modifier = () => { setEdition({ avant: infos, b: brouillonDe(infos) }); if (repliee) basculer(); };

  if (absente) return <p className="note-check" role="status">La « Fiche projet » n'est pas encore activée : le script SQL « check-infos.sql » doit être lancé une fois dans Supabase.</p>;
  if (chargement || erreur) return null;

  const titre = <h2 className="card-title min-w-0 truncate">Fiche projet · {nom}</h2>;

  if (edition) {
    const { b } = edition;
    const maj = (n: Partial<Brouillon>) => setEdition({ ...edition, b: { ...b, ...n } });
    const changer = (cle: string, c: Partial<Ligne>) => maj({ lignes: b.lignes.map((l) => (l.cle === cle ? { ...l, ...c } : l)) });
    const ajouter = (groupe: Groupe, theme = "") => maj({ lignes: [...b.lignes, { cle: crypto.randomUUID(), id: null, groupe, theme, libelle: "", valeur: "" }] });
    const valider = async () => { setEnvoi(true); const ok = await enregistrer(edition.avant, b); setEnvoi(false); if (ok) setEdition(null); };
    // Style tableau : cases collees, a angles droits ; seule la case en cours de saisie est encadree
    const lignesTableau = (groupe: Groupe, theme = "") => (
      <>
        {b.lignes.filter((l) => l.groupe === groupe && l.theme === theme).map((l) => (
          <div key={l.cle} className="flex border-b border-border" data-ligne-fiche>
            <input className={cn(CASE, "w-[36%] shrink-0 border-r border-border bg-muted/60 text-muted-foreground")} value={l.libelle} maxLength={60} placeholder="Libellé" aria-label="Libellé" onChange={(e) => changer(l.cle, { libelle: e.target.value })} />
            <input className={cn(CASE, "flex-1 font-medium")} value={l.valeur} maxLength={VALEUR_MAX} placeholder="À remplir" aria-label={l.libelle || "Valeur"} onChange={(e) => changer(l.cle, { valeur: e.target.value })} />
            {/* Fiche choisie sur une ligne vide : son nom sert de valeur */}
            {groupe === "technique" && <LierFiche libelle={l.libelle} fiche={l.fiche ?? null} onChange={(fiche) => changer(l.cle, { fiche, ...(fiche && !l.valeur.trim() ? { valeur: fiche.nom.slice(0, VALEUR_MAX) } : {}) })} />}
            <button type="button" className="inline-flex w-10 shrink-0 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground md:w-9" aria-label={`Retirer « ${l.libelle || "cette ligne"} »`} onClick={() => maj({ lignes: b.lignes.filter((x) => x.cle !== l.cle) })}><X className="size-4" /></button>
          </div>
        ))}
        <button type="button" className="flex w-full items-center gap-1 px-3 py-2 text-left text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground max-md:min-h-11" onClick={() => ajouter(groupe, theme)}><Plus className="size-3.5" aria-hidden="true" />Ajouter une info</button>
      </>
    );
    return (
      <section className="panel p-4" aria-label="Fiche projet">
        <form onSubmit={(e) => { e.preventDefault(); void valider(); }}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {titre}
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setEdition(null)}>Annuler</Button>
              <Button type="submit" size="sm" disabled={envoi}>Enregistrer la fiche</Button>
            </div>
          </div>
          <p className="mb-4 text-xs text-muted-foreground">Tout se modifie, libellés et noms de thèmes compris. Les lignes laissées vides ne s'affichent pas.</p>
          <div className="grid gap-x-8 gap-y-5 xl:grid-cols-2">
            {(["chantier", "contacts"] as const).map((g) => <div key={g}><h3 className="mb-2 text-sm font-semibold">{TITRES[g]}</h3><div className="border border-border">{lignesTableau(g)}</div></div>)}
          </div>
          <h3 className="mb-2 mt-5 text-sm font-semibold">{TITRES.technique}</h3>
          <div className="grid gap-x-8 gap-y-5 xl:grid-cols-2">
            {b.themes.map((t) => (
              <div key={t.cle} className="self-start border border-border" data-theme-fiche>
                <input className={cn(CASE, "block w-full border-b border-border bg-muted font-semibold")} value={t.nom} maxLength={40} placeholder="Nom du thème (ex. Vitrages)" aria-label="Nom du thème" onChange={(e) => maj({ themes: b.themes.map((x) => (x.cle === t.cle ? { ...x, nom: e.target.value } : x)) })} />
                {lignesTableau("technique", t.cle)}
              </div>
            ))}
          </div>
          <Button type="button" size="sm" variant="outline" className="mt-4 gap-1" onClick={() => {
            const cle = crypto.randomUUID();
            maj({ themes: [...b.themes, { cle, nom: "" }], lignes: [...b.lignes, { cle: crypto.randomUUID(), id: null, groupe: "technique", theme: cle, libelle: "", valeur: "" }] });
          }}><Plus className="size-3.5" aria-hidden="true" />Ajouter un thème</Button>
        </form>
      </section>
    );
  }

  if (!infos.length) {
    return (
      <section className="panel flex flex-wrap items-center justify-between gap-2 p-3 pl-4" aria-label="Fiche projet">
        <p className="min-w-0 text-sm text-muted-foreground">Adresse, contacts, isolant, teintes… gardez ici l'essentiel de ce projet.</p>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={modifier}><Pencil className="size-3.5" aria-hidden="true" />Remplir la fiche</Button>
      </section>
    );
  }

  const d = derniere(infos);
  const gauche = (["chantier", "contacts"] as const).map((g) => ({ g, l: parTheme(infos, g).flatMap((t) => t.infos) })).filter((x) => x.l.length);
  const technique = parTheme(infos, "technique");
  return (
    <section className="panel p-4" aria-label="Fiche projet" data-fiche>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {titre}
        <div className="flex items-center gap-2">
          {d && <span className="text-xs text-muted-foreground max-md:hidden">{signature(d)}</span>}
          <Button size="sm" variant="outline" className="gap-1.5" onClick={modifier}><Pencil className="size-3.5" aria-hidden="true" />Modifier la fiche</Button>
          <Button size="sm" variant="ghost" className="gap-1" aria-expanded={!repliee} onClick={basculer}>{repliee ? "Déplier" : "Replier"}{repliee ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronUp className="size-4" aria-hidden="true" />}</Button>
        </div>
      </div>
      {!repliee && (
        <>
          <div className={cn("relative mt-3", deborde && !toutVoir && "overflow-hidden")} style={deborde && !toutVoir ? { maxHeight: HAUTEUR_MAX } : undefined}>
            <div ref={corps} className={cn("grid gap-x-8 gap-y-4 text-sm", gauche.length > 0 && technique.length > 0 && "lg:grid-cols-[250px_minmax(0,1fr)]")}>
              {gauche.length > 0 && (
                <div className={cn("grid content-start gap-x-8 gap-y-4", !technique.length && "md:grid-cols-2")}>
                  {gauche.map(({ g, l }) => (
                    <div key={g}>
                      <h3 className="mb-2 border-b border-border pb-1.5 font-semibold">{TITRES[g]}</h3>
                      <dl className="space-y-2">{l.map((i) => <div key={i.id} title={signature(i)}><dt className="text-xs text-muted-foreground">{i.libelle}</dt><dd><Valeur i={i} /></dd></div>)}</dl>
                    </div>
                  ))}
                </div>
              )}
              {technique.length > 0 && (
                <div className="min-w-0">
                  <h3 className="mb-2 border-b border-border pb-1.5 font-semibold">{TITRES.technique}</h3>
                  <div className="gap-x-8 xl:columns-2">
                    {technique.map((t) => (
                      <div key={t.theme} className="mb-4 break-inside-avoid">
                        <h4 className="mb-1 text-[13px] font-semibold text-[var(--app-ink)]">{t.theme || "Divers"}</h4>
                        <dl>{t.infos.map((i) => <div key={i.id} title={signature(i)} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2.5 py-1"><dt className="pt-px text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{i.libelle}</dt><dd><Valeur i={i} /></dd></div>)}</dl>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          {deborde && <Button size="sm" variant="ghost" className="mt-2 w-full border-t border-border" onClick={() => setToutVoir((v) => !v)}>{toutVoir ? "Réduire" : "Tout afficher"}</Button>}
        </>
      )}
    </section>
  );
}
