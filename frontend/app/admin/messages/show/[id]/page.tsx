'use client';

import { useShow, useNavigation, useDelete, useUpdate } from "@refinedev/core";
import { ArrowLeft, Trash as Trash2, Download, Printer, ShareNetwork as Share2, CircleNotch as Loader2, PaperPlaneTilt as Send, Envelope as Mail, Translate as Languages, Sparkle as Sparkles } from '@phosphor-icons/react';
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { annoncer, confirmer } from '@/components/panel/Retours'
import { Bouton, Carte, EnTetePage, Vues, classesSaisie } from '@/components/panel/ui'
import { Enregistreur, LecteurVocal, type MessageVocal as ChatMessage } from '@/components/messages/Vocal'
import { estVocal } from '@/lib/messages-vocaux'

interface MessageRecord {
    id: string;
    type: string;
    nom: string;
    prenom: string;
    email: string;
    telephone?: string;
    sujet?: string;
    message: string;
    created_at: string;
    lu?: boolean;
    date_rdv?: string;
    duree?: string;
}

/** `chat` = conversation ouverte dans l'app mobile, `support` = chat du site ou espace client. */
const ORIGINE: Record<string, string> = { chat: 'App mobile', support: 'Chat du site', contact: 'Formulaire de contact', rdv: 'Rendez-vous' }

const dateHeure = (d?: string) => {
    const quand = d ? new Date(d) : null
    return quand && !isNaN(quand.getTime()) ? quand.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '-'
}

/* Tous les messages se lisent et se répondent ici, quel que soit leur type : l'app écrit dans le fil le plus récent
   du client, qui peut être une demande de rendez-vous ou un formulaire de contact. */
export default function MessageShow() {
    const { id } = useParams();
    const { list } = useNavigation();
    const { query } = useShow<MessageRecord>({
        resource: "messages",
        id: id as string,
    });

    const { mutate: deleteItem } = useDelete();
    const { mutate: updateItem } = useUpdate();
    // Aucun notificationProvider Refine : sans onError, un échec était muet.
    const echec = (quoi: string) => (err: unknown) =>
        annoncer(`${quoi} : ${(err as { message?: string })?.message || 'erreur'}`);

    const record = query?.data?.data;
    const isLoading = query?.isLoading;

    const [fil, setFil] = useState<ChatMessage[]>([]);
    const [reponse, setReponse] = useState("");
    const [envoi, setEnvoi] = useState<'chat' | 'email' | null>(null);
    const [redige, setRedige] = useState(false);
    const [translatingOwn, setTranslatingOwn] = useState(false);
    const [translations, setTranslations] = useState<Record<string, { translated?: string, sourceLanguage?: string, translating?: boolean }>>({});
    const [langueClient, setLangueClient] = useState("Français");
    const finDuFil = useRef<HTMLDivElement>(null);

    const ajouter = (msg: ChatMessage) => setFil(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);

    // Fil et temps réel
    useEffect(() => {
        if (!id) return;
        let vivant = true;
        supabase
            .from('chat_messages')
            .select('*')
            .eq('conversation_id', id)
            .order('created_at', { ascending: true })
            .then(({ data, error }) => {
                if (!vivant) return;
                if (error) annoncer(`Conversation non chargée : ${error.message}`);
                else setFil((data || []) as ChatMessage[]);
            });

        const channel = supabase.channel(`admin_chat_${id}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages',
                filter: `conversation_id=eq.${id}`
            }, (payload) => ajouter(payload.new as ChatMessage))
            .subscribe();

        return () => { vivant = false; supabase.removeChannel(channel); };
    }, [id]);

    useEffect(() => {
        finDuFil.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, [fil.length, isLoading]); // le fil peut arriver avant la fiche : la conversation n'est alors pas encore affichée

    // Traduction des messages du client
    useEffect(() => {
        fil.forEach(msg => {
            if (msg.role !== 'client' || estVocal(msg) || translations[msg.id]) return;
            setTranslations(prev => prev[msg.id] ? prev : { ...prev, [msg.id]: { translating: true } });
            fetch('/api/ai/translate-message', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: msg.content, mode: 'detect_and_translate' })
            })
                .then(r => r.json())
                .then(data => {
                    setTranslations(prev => ({ ...prev, [msg.id]: { translated: data.translated, sourceLanguage: data.sourceLanguage } }));
                    if (data.sourceLanguage && data.sourceLanguage !== "Inconnue") setLangueClient(data.sourceLanguage);
                })
                .catch(() => setTranslations(prev => ({ ...prev, [msg.id]: {} })));
        });
    }, [fil, translations]);

    if (isLoading) {
        return (
            <div className="flex items-center justify-center gap-3 py-40 text-sm text-panel-muted">
                <Loader2 size={18} className="animate-spin" /> Chargement du message
            </div>
        );
    }
    if (!record) return null;

    const nomClient = `${record.prenom || ''} ${record.nom || ''}`.trim() || 'Client';
    const marquer = (lu: boolean) =>
        updateItem({ resource: "messages", id: id as string, values: { lu } }, { onError: echec("Statut non modifié") });

    /** Chat : visible dans l'app et l'espace client. E-mail : le même message part aussi de l'adresse officielle. */
    const repondre = async (canal: 'chat' | 'email') => {
        const texte = reponse.trim();
        if (!texte || envoi) return;
        setEnvoi(canal);
        try {
            const res = await fetch('/api/support/agent_reply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: id, content: texte })
            });
            const recu = await res.json().catch(() => ({}));
            // Texte gardé dans le champ tant que le message n'est pas enregistré.
            if (!res.ok || !recu.message) { annoncer(`Message non envoyé : ${recu.error || `HTTP ${res.status}`}`); return; }
            ajouter(recu.message as ChatMessage);
            setReponse("");
            if (!record.lu) marquer(true);

            if (canal === 'email') {
                const mail = await fetch('/api/email/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        to: record.email,
                        subject: `Retour Gagnant : Réponse à : ${record.sujet || 'votre message'}`,
                        message: texte,
                        clientName: nomClient,
                        context: 'agent_reply',
                        relatedId: record.id,
                        language: langueClient
                    })
                });
                if (mail.ok) annoncer(`E-mail envoyé à ${record.email}`);
                else annoncer(`Réponse enregistrée dans le chat, mais e-mail non envoyé : ${(await mail.json().catch(() => ({}))).error || `HTTP ${mail.status}`}`);
            }
        } catch {
            annoncer("Envoi interrompu (erreur réseau). Vérifiez la conversation avant de renvoyer.");
        } finally {
            setEnvoi(null);
        }
    };

    const traduireReponse = async () => {
        if (!reponse.trim()) return;
        setTranslatingOwn(true);
        try {
            const res = await fetch('/api/ai/translate-message', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: reponse, mode: 'translate_to', targetLanguage: langueClient })
            });
            const data = await res.json();
            if (data.translated) setReponse(data.translated);
            else annoncer("Traduction indisponible pour le moment.");
        } catch {
            annoncer("Traduction indisponible pour le moment.");
        } finally {
            setTranslatingOwn(false);
        }
    };

    const proposerReponse = async () => {
        const dernierDuClient = [...fil].reverse().find(m => m.role === 'client');
        if (dernierDuClient && estVocal(dernierDuClient)) { annoncer("Le dernier message du client est un vocal : écoutez-le pour y répondre."); return; }
        const dernier = dernierDuClient?.content || record.message;
        setRedige(true);
        try {
            const resp = await fetch('/api/ai/admin-help', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: `Rédige une réponse professionnelle et chaleureuse au message suivant de ${nomClient}.
                    Retour Gagnant est à l'écoute et prêt à accompagner. Si c'est un rendez-vous, confirme l'intérêt.
                    N'invente aucun prix, délai ni engagement. Langue : ${langueClient}.

                    Message du client :
                    "${dernier}"`
                })
            });
            const data = await resp.json();
            if (data.text) setReponse(data.text);
            else annoncer("Aucune proposition disponible pour le moment.");
        } catch {
            annoncer("Aucune proposition disponible pour le moment.");
        } finally {
            setRedige(false);
        }
    };

    const exporter = () => {
        // Texte lisible (pas de JSON : décision du 13/08/2026).
        const texte = [
            `Message du ${dateHeure(record.created_at)}`,
            `De : ${nomClient} <${record.email}>${record.telephone ? ', ' + record.telephone : ''}`,
            `Type : ${ORIGINE[record.type] || record.type}${record.sujet ? ', sujet : ' + record.sujet : ''}`,
            '', record.message || '',
            ...fil.flatMap(m => ['', `${m.role === 'agent' ? 'Retour Gagnant' : nomClient}, ${dateHeure(m.created_at)}`, m.content]),
        ].join('\n')
        const url = URL.createObjectURL(new Blob([texte], { type: 'text/plain;charset=utf-8' }))
        const a = document.createElement('a'); a.href = url; a.download = `message-${record.id.slice(0, 8)}.txt`; a.click()
        URL.revokeObjectURL(url)
    };

    // Le premier message d'un chat est enregistré deux fois (fiche et fil) : affiché une seule.
    const premierEnDouble = fil[0]?.role === 'client' && fil[0].content.trim() === (record.message || '').trim();
    const bulles: ChatMessage[] = premierEnDouble || !record.message ? fil
        : [{ id: 'origine', conversation_id: record.id, role: 'client', content: record.message, created_at: record.created_at }, ...fil];

    return (
        <div className="pb-10">
            <button type="button" onClick={() => list("messages")} className="mb-3 inline-flex items-center gap-2 text-sm text-panel-muted hover:text-panel-heading">
                <ArrowLeft size={16} /> Messages
            </button>
            <EnTetePage
                titre={nomClient}
                contexte={`${ORIGINE[record.type] || record.type}, ${dateHeure(record.created_at)}`}
                actions={
                    <Bouton onClick={async () => {
                        if (await confirmer("Supprimer définitivement ce message et sa conversation ?")) {
                            // Retour à la liste seulement après suppression effective.
                            deleteItem({ resource: "messages", id: id as string }, {
                                onSuccess: () => list("messages"),
                                onError: echec("Suppression impossible"),
                            });
                        }
                    }}>
                        <Trash2 size={16} /> Supprimer
                    </Bouton>
                }
            />

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                <Carte titre={record.sujet || 'Conversation'} className="flex h-[calc(100dvh-345px)] min-h-[440px] flex-col overflow-hidden lg:h-[calc(100dvh-220px)] lg:min-h-[480px]">
                    <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5" aria-live="polite">
                        {bulles.map((msg) => {
                            const agent = msg.role === 'agent';
                            const tr = translations[msg.id];
                            return (
                                <div key={msg.id} className={cn('flex flex-col gap-1', agent ? 'items-end' : 'items-start')}>
                                    <div className={cn('max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-4 py-3 text-sm leading-relaxed sm:max-w-[70%]',
                                        agent ? 'bg-panel-action text-panel-on-action' : 'bg-panel-alt text-panel-heading')}>
                                        {estVocal(msg) ? <LecteurVocal message={msg} /> : msg.content}
                                    </div>
                                    {!agent && tr?.translated && tr.translated !== msg.content && (
                                        <p className="max-w-[85%] whitespace-pre-wrap px-1 text-[13px] text-panel-muted sm:max-w-[70%]">
                                            <Languages size={13} className="mr-1 inline" />{tr.translated} <span className="text-panel-faint">({tr.sourceLanguage})</span>
                                        </p>
                                    )}
                                    <span className="px-1 text-xs text-panel-faint">{agent ? 'Retour Gagnant, ' : ''}{dateHeure(msg.created_at)}</span>
                                </div>
                            );
                        })}
                        <div ref={finDuFil} />
                    </div>

                    <form className="border-t border-panel-border p-4" onSubmit={(e: FormEvent) => { e.preventDefault(); void repondre('chat'); }}>
                      <Enregistreur key={record.id} conversation={record.id} role="agent" onEnvoye={(m) => { ajouter(m); if (!record.lu) marquer(true); }}>
                      {(micro) => <div className="space-y-3">
                        <textarea
                            aria-label={`Votre réponse à ${nomClient}`}
                            placeholder={`Répondre à ${nomClient}`}
                            value={reponse}
                            onChange={(e) => setReponse(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void repondre('chat'); } }}
                            rows={reponse.length > 160 ? 5 : 2}
                            className={cn(classesSaisie, 'h-auto resize-y py-2.5 leading-relaxed')}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="order-last flex flex-wrap items-center gap-2 lg:order-none">
                            <Bouton variante="discret" onClick={proposerReponse} disabled={redige}>
                                {redige ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} <span className="sm:hidden">Proposer</span><span className="max-sm:hidden">Proposer une réponse</span>
                            </Bouton>
                            <Bouton variante="discret" onClick={traduireReponse} disabled={!reponse.trim() || translatingOwn}>
                                {translatingOwn ? <Loader2 size={16} className="animate-spin" /> : <Languages size={16} />} <span className="sm:hidden">Traduire</span><span className="max-sm:hidden">Traduire en {langueClient.toLowerCase()}</span>
                            </Bouton>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                            <Bouton onClick={() => void repondre('email')} disabled={!reponse.trim() || !record.email || !!envoi}>
                                {envoi === 'email' ? <Loader2 size={16} className="animate-spin" /> : <Mail size={16} />} <span className="sm:hidden">E-mail</span><span className="max-sm:hidden">Envoyer par e-mail</span>
                            </Bouton>
                            <Bouton type="submit" variante="principal" disabled={!reponse.trim() || !!envoi}>
                                {envoi === 'chat' ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Répondre dans le chat
                            </Bouton>
                            {!reponse.trim() && !envoi && micro}
                          </div>
                        </div>
                        <p className="text-xs text-panel-faint max-sm:hidden">
                            Chat : le client lit la réponse dans l’app et son espace client. E-mail : elle part aussi de l’adresse officielle.
                        </p>
                      </div>}
                      </Enregistreur>
                    </form>
                </Carte>

                <div className="space-y-4">
                    <Carte titre="Client">
                        <dl className="space-y-3 px-5 py-4 text-sm">
                            <Info libelle="E-mail" valeur={record.email} />
                            <Info libelle="Téléphone" valeur={record.telephone} />
                            {record.type === 'rdv' && <Info libelle="Date souhaitée" valeur={record.date_rdv} />}
                            {record.type === 'rdv' && <Info libelle="Durée ou motif" valeur={record.duree} />}
                        </dl>
                        <div className="border-t border-panel-border px-5 py-4">
                            <Vues libelle="Statut du message" valeur={record.lu ? 'lu' : 'nonlu'} onChange={(v) => marquer(v === 'lu')}
                                vues={[{ valeur: 'nonlu', libelle: 'Non lu' }, { valeur: 'lu', libelle: 'Traité' }]} />
                        </div>
                    </Carte>
                    <div className="flex flex-wrap gap-2">
                        <Bouton taille="petit" onClick={() => window.print()}><Printer size={14} /> Imprimer</Bouton>
                        <Bouton taille="petit" onClick={exporter}><Download size={14} /> Exporter</Bouton>
                        <Bouton taille="petit" onClick={() => {
                            const corps = `Message de ${nomClient} (${record.email}) :\n\n${record.message || ''}`
                            window.location.href = `mailto:?subject=${encodeURIComponent('Fwd : ' + (record.sujet || 'Message client'))}&body=${encodeURIComponent(corps)}`
                        }}><Share2 size={14} /> Transférer</Bouton>
                    </div>
                </div>
            </div>
        </div>
    );
}

function Info({ libelle, valeur }: { libelle: string; valeur?: string }) {
    return (
        <div>
            <dt className="text-[13px] text-panel-muted">{libelle}</dt>
            <dd className="mt-0.5 break-words text-panel-heading">{valeur || 'Non renseigné'}</dd>
        </div>
    );
}
