'use client';

import { useTranslation, T } from '@/lib/translation';
import { useList } from "@refinedev/core";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, FloppyDisk as Save, Envelope as Mail, HardDrives as Server, Fingerprint, PaperPlaneTilt as Send, CircleNotch as Loader2, CheckCircle as CheckCircle2, WarningCircle as AlertCircle } from '@phosphor-icons/react';
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { annoncer } from '@/components/panel/Retours'

/* Enregistre un réglage par sa CLÉ (la table `settings` n'a pas de colonne
   `id`) : la page envoyait des mises à jour par identifiant qui ne visaient
   aucune ligne, puis affichait « succès ». Chaque échec est remonté. */
async function enregistrerReglage(key: string, value: string, category: string): Promise<string | null> {
    try {
        const res = await fetch('/api/admin/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value, category }),
        })
        if (res.ok) return null
        const j = await res.json().catch(() => ({}))
        return `${key} : ${j.error || `HTTP ${res.status}`}`
    } catch (e) {
        return `${key} : ${e instanceof Error ? e.message : 'réseau'}`
    }
}


interface SettingItem {
    id: string;
    key: string;
    value: string;
    description?: string;
}

export default function EmailSettingsPage() {
    const { t } = useTranslation();
    const queryResult = useList<SettingItem>({
        resource: "settings",
        pagination: { mode: "off" }
    });
    const settingsData = queryResult.query?.data;
    const isLoading = queryResult.query?.isLoading;

    const [isSaving, setIsSaving] = useState(false);
    const [isTesting, setIsTesting] = useState(false);
    const [testResult, setTestResult] = useState<{ success?: boolean, message?: string } | null>(null);

    const [form, setForm] = useState({
        smtp_host: "smtp.gmail.com",
        smtp_port: "465",
        smtp_user: "",
        smtp_pass: "",
        smtp_from_email: "",
        smtp_from_name: "Retour Gagnant"
    });

    // Mapping of key values in DB to their IDs internally so we can update them
    const [settingIds, setSettingIds] = useState<Record<string, string>>({});

    useEffect(() => {
        if (settingsData?.data) {
            const newForm = { ...form };
            const newIds: Record<string, string> = {};

            settingsData.data.forEach((item) => {
                if (item.key in newForm) {
                    (newForm as Record<string, string>)[item.key] = item.value || "";
                    newIds[item.key] = item.id;
                }
            });

            setForm(newForm);
            setSettingIds(newIds);
        }
    }, [settingsData]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const erreurs = (await Promise.all(
                Object.entries(form).map(([key, value]) => enregistrerReglage(key, String(value ?? ''), 'email')),
            )).filter((e): e is string => !!e);
            if (erreurs.length) annoncer(`Certains réglages n'ont pas été enregistrés :\n${erreurs.join('\n')}`);
            else annoncer("Paramètres sauvegardés avec succès !");
        } finally {
            setIsSaving(false);
        }
    };

    const handleTest = async () => {
        if (!form.smtp_user || !form.smtp_from_email) {
            setTestResult({ success: false, message: "Veuillez configurer et sauvegarder une adresse d'envoi avant de tester." });
            return;
        }

        setIsTesting(true);
        setTestResult(null);

        try {
            const res = await fetch('/api/settings/email/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: form.smtp_user })
            });
            const data = await res.json();

            if (res.ok && data.success) {
                setTestResult({ success: true, message: "L'e-mail de test est bien parti. Vérifiez votre boîte de réception (" + form.smtp_user + ")." });
            } else {
                setTestResult({ success: false, message: data.error || "La connexion au serveur SMTP a échoué. Vérifiez vos identifiants ou le mot de passe d'application." });
            }
        } catch (e) {
            setTestResult({ success: false, message: "Erreur réseau lors du test d'envoi." });
        } finally {
            setIsTesting(false);
        }
    };

    if (isLoading) {
        return (
            <div className="min-h-[50vh] flex flex-col items-center justify-center">
                <Loader2 className="animate-spin text-panel-muted mb-4" size={40} />
                <p className="text-xs text-panel-muted font-medium  "><T>Lecture des protocoles SMTP...</T></p>
            </div>
        );
    }

    const isGmail = form.smtp_host.includes("gmail");

    return (
        <div className="max-w-4xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8 bg-panel-surface p-6 rounded-[2.5rem] border border-panel-border ">
                <div className="flex items-center gap-6">
                    <Link aria-label="Retour" href="/admin/settings" className="p-4 bg-panel-surface border border-panel-border rounded-xl text-panel-muted hover:text-panel-muted transition-colors">
                        <ArrowLeft size={24} />
                    </Link>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading"><span className="text-panel-muted"><T>Serveur</T></span> <T>d&apos;EMAILS</T></h1>
                        <p className="text-xs text-panel-muted font-medium   mt-1"><T>SMTP & facturation web</T></p>
                    </div>
                </div>

                <div className="flex gap-4 w-full md:w-auto">
                    <Button onClick={handleSave} disabled={isSaving} className="w-full md:w-auto bg-panel-action hover:bg-panel-action-hover text-panel-on-action h-16 px-8 rounded-[1.5rem] font-medium  gap-2  transition-colors">
                        {isSaving ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
                        SAUVEGARDER
                    </Button>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-10">
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl relative">
                    <div className="absolute top-0 right-0 w-64 h-64 bg-panel-badge blur-[80px] rounded-full pointer-events-none" />
                    <div className="p-10 space-y-8 relative z-10">
                        <div className="flex items-center gap-4 border-b border-panel-border pb-8 mb-8">
                            <div className="w-14 h-14 rounded-2xl bg-panel-badge border border-panel-border flex items-center justify-center">
                                <Server size={24} className="text-panel-muted" />
                            </div>
                            <div>
                                <h3 className="text-xl font-medium text-panel-heading"><T>Protocole de transmission</T></h3>
                                <p className="text-xs text-panel-muted"><T>Configurez la liaison sortante des emails (Gmail ou SMTP Privé)</T></p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Serveur sortant (hôte)</T></label>
                                <input aria-label="Serveur Sortant (Hôte)"
                                    name="smtp_host"
                                    value={form.smtp_host}
                                    onChange={handleChange}
                                    placeholder={t("smtp.gmail.com")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border transition-colors font-mono text-sm"
                                />
                            </div>
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Port</T></label>
                                <input aria-label="Port"
                                    name="smtp_port"
                                    value={form.smtp_port}
                                    onChange={handleChange}
                                    placeholder={t("465 ou 587")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border transition-colors font-mono text-sm"
                                />
                            </div>

                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                    <Fingerprint size={12} /> Email (Utilisateur)
                                </label>
                                <input aria-label="Email (Utilisateur)"
                                    name="smtp_user"
                                    type="email"
                                    value={form.smtp_user}
                                    onChange={handleChange}
                                    placeholder={t("votre.adresse@gmail.com")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border-strong shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-mono text-sm"
                                />
                            </div>
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1 flex items-center gap-2">
                                    <Fingerprint size={12} /> Mot de Passe {isGmail && "(Mot de passe d'Application)"}
                                </label>
                                <input aria-label="••••••••••••••••"
                                    name="smtp_pass"
                                    type="password"
                                    value={form.smtp_pass}
                                    onChange={handleChange}
                                    placeholder="••••••••••••••••"
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-border-strong shadow-[inset_0_2px_10px_rgba(0,0,0,0.5)] transition-colors font-mono text-sm"
                                />
                                {isGmail && (
                                    <p className="text-xs text-panel-muted mt-2 px-1">
                                        Sur Gmail, n&apos;utilisez pas votre vrai mot de passe. Allez dans compte Google {">"} Sécurité {">"} Validation en 2 étapes {">"} <b><T>Mots de passe des applications</T></b>.
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="pt-8 mt-8 border-t border-panel-border grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Nom visible par les clients</T></label>
                                <input aria-label="Nom visible par les clients"
                                    name="smtp_from_name"
                                    value={form.smtp_from_name}
                                    onChange={handleChange}
                                    placeholder={t("Retour Gagnant - agence")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors font-medium text-sm"
                                />
                            </div>
                            <div className="space-y-3">
                                <label className="text-xs font-medium text-panel-muted   ml-1"><T>Adresse affichée (Reply-To)</T></label>
                                <input aria-label="Adresse affichée (Reply-To)"
                                    name="smtp_from_email"
                                    value={form.smtp_from_email}
                                    onChange={handleChange}
                                    placeholder={t("contact@retourgagnantbenin.bj")}
                                    className="w-full bg-panel-surface border border-panel-border rounded-xl py-4 px-6 text-panel-heading focus:outline-none focus:border-panel-accent transition-colors font-mono text-sm"
                                />
                            </div>
                        </div>
                    </div>
                </Card>

                {/* Test Panel */}
                <Card className="bg-panel-surface border-panel-border overflow-hidden rounded-[3rem] shadow-2xl">
                    <div className="p-10 flex flex-col md:flex-row items-center justify-between gap-8">
                        <div>
                            <h3 className="text-xl font-medium text-panel-heading flex items-center gap-3">
                                <Send className="text-panel-muted" size={24} /> Ping Diagnostique
                            </h3>
                            <p className="text-xs text-panel-muted mt-2"><T>Envoyez un e-mail de test via l&apos;API Nodemailer pour valider la configuration et les credentials.</T></p>
                        </div>
                        <Button
                            onClick={handleTest}
                            disabled={isTesting || !form.smtp_user}
                            variant="outline"
                            className="bg-transparent border-panel-border text-panel-heading hover:bg-white hover:text-black shrink-0 h-16 px-8 rounded-[1.5rem] font-medium  gap-2"
                        >
                            {isTesting ? <Loader2 className="animate-spin" size={20} /> : <Mail size={20} />}
                            TESTER LA LIAISON
                        </Button>
                    </div>

                    <AnimatePresence>
                        {testResult && (
                            <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                className={cx("p-6 border-t font-mono text-xs flex items-start gap-4", testResult.success ? "bg-panel-accent-soft border-panel-border-strong text-panel-accent" : "bg-panel-badge border-panel-border text-panel-retard")}
                            >
                                {testResult.success ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
                                {testResult.message}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </Card>
            </div>
        </div>
    );
}

function cx(...classes: (string | undefined | null | false)[]) { return classes.filter(Boolean).join(' '); }
