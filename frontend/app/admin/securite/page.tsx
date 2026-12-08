'use client'

import { useState, useEffect, useCallback } from 'react'
import { Shield, Prohibit as Ban, Pulse as Activity, ArrowClockwise as RefreshCw, Trash as Trash2, Plus, FloppyDisk as Save, Warning as AlertTriangle, CheckCircle as CheckCircle2, Clock, Globe, Lightning as Zap, Gear as Settings, CaretLeft as ChevronLeft, CaretRight as ChevronRight, MagnifyingGlass as Search, Funnel as Filter, ToggleLeft, ToggleRight, BookOpen, Sliders, Eye, EyeSlash as EyeOff, XCircle } from '@phosphor-icons/react';
import { annoncer, confirmer } from '@/components/panel/Retours'
import { pluriel } from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────
interface IpBlock {
    id: string; ip: string; reason: string
    blocked_by: 'auto' | 'manual'; violation_count: number
    blocked_at: string; expires_at: string | null
}
interface WafLog {
    id: string; ip: string; method: string; path: string
    user_agent: string; threat_type: string; threat_detail: string | null
    score: number; created_at: string
}
interface WafSummary {
    recentLogs: WafLog[]; blockedIps: IpBlock[]
    threatStats: Record<string, number>; topIps: { ip: string; count: number }[]
    totalLogs24h: number; totalBlocked: number
    error?: string;
}
interface CustomRule {
    id: string; name: string; pattern: string; category: string
    description: string; severity: number; targets: string[]
    enabled: boolean; created_at: string
}
interface WafConfig {
    enabled: string; paranoia_level: string
    blocked_countries: string; whitelisted_ips: string; whitelisted_paths: string
}

// ── Constantes ────────────────────────────────────────────────
const THREAT_LABELS: Record<string, string> = {
    sql_injection: 'Injection SQL', xss: 'XSS',
    path_traversal: 'Path traversal', lfi: 'LFI', rfi: 'RFI',
    rce: 'Exec. Code', command_injection: 'Cmd injection',
    php_injection: 'PHP injection', nodejs_injection: 'Node.js injection',
    ssrf: 'SSRF', xxe: 'XXE', http_smuggling: 'HTTP smuggling',
    scanner_detection: 'Scanner', protocol_violation: 'Protocole',
    session_fixation: 'Session', data_leakage: 'Fuite données',
    rate_limit: 'Rate limit', blocked_ip: 'IP bloquée',
    geo_block: 'Geo block', custom_rule: 'Règle custom',
}
const THREAT_COLORS: Record<string, string> = {
    sql_injection: 'text-panel-retard bg-panel-badge border-panel-border',
    xss: 'text-panel-muted bg-panel-badge border-panel-border',
    rce: 'text-panel-retard bg-panel-badge border-panel-border',
    command_injection: 'text-panel-retard bg-panel-badge border-panel-border',
    ssrf: 'text-panel-muted bg-panel-badge border-panel-border',
    lfi: 'text-panel-accent bg-panel-badge border-panel-border-strong',
    rfi: 'text-panel-accent bg-panel-badge border-panel-border-strong',
    scanner_detection: 'text-panel-muted bg-panel-badge border-panel-border',
    rate_limit: 'text-panel-muted bg-panel-badge border-panel-border',
    blocked_ip: 'text-panel-muted bg-panel-badge border-panel-border',
    geo_block: 'text-panel-muted bg-panel-badge border-panel-border',
    custom_rule: 'text-panel-muted bg-panel-badge border-panel-border-strong',
}
const SEV_LABELS: Record<number, { label: string; color: string }> = {
    1: { label: 'CRITIQUE', color: 'text-panel-retard' },
    2: { label: 'ERREUR',   color: 'text-panel-muted' },
    3: { label: 'ALERTE',   color: 'text-panel-accent' },
    4: { label: 'NOTICE',   color: 'text-panel-muted' },
    5: { label: 'INFO',     color: 'text-panel-muted' },
}
const PAGE_SIZE = 20

// ── Helpers pour le formatage sécurisé des dates (évite les crashs si timestamps invalides) ──
const formatTimeSafe = (dateStr: string | null | undefined) => {
    if (!dateStr) return 'N/A'
    const d = new Date(dateStr)
    return isNaN(d.getTime()) ? 'N/A' : d.toLocaleTimeString('fr-FR')
}

const formatDateTimeSafe = (dateStr: string | null | undefined) => {
    if (!dateStr) return 'N/A'
    const d = new Date(dateStr)
    return isNaN(d.getTime()) ? 'N/A' : d.toLocaleString('fr-FR')
}

// ══════════════════════════════════════════════════════════════
export default function SecuritePage() {
    const [tab, setTab]           = useState<'overview' | 'logs' | 'blocks' | 'rules' | 'config'>('overview')
    const [summary, setSummary]   = useState<WafSummary | null>(null)
    const [logs, setLogs]         = useState<WafLog[]>([])
    const [totalLogs, setTotalLogs] = useState(0)
    const [logsPage, setLogsPage] = useState(0)
    const [rules, setRules]       = useState<CustomRule[]>([])
    const [config, setConfig]     = useState<WafConfig | null>(null)
    const [loading, setLoading]   = useState(true)
    const [refreshing, setRefreshing] = useState(false)
    const [logSearch, setLogSearch] = useState('')

    // Blocage IP manuel
    const [newIp, setNewIp]       = useState('')
    const [newReason, setNewReason] = useState('')
    const [blocking, setBlocking] = useState(false)
    const [blockMsg, setBlockMsg] = useState('')

    // Nouvelle règle
    const [showRuleForm, setShowRuleForm] = useState(false)
    const [ruleForm, setRuleForm] = useState({
        name: '', pattern: '', category: 'custom', description: '',
        severity: 2, targets: ['all'], enabled: true,
    })
    const [ruleMsg, setRuleMsg]   = useState('')
    const [savingRule, setSavingRule] = useState(false)
    const [testResult, setTestResult] = useState<{ matched: boolean; error?: string } | null>(null)

    // Config éditable
    const [editConfig, setEditConfig] = useState<Partial<WafConfig>>({})
    const [savingConfig, setSavingConfig] = useState(false)
    const [configMsg, setConfigMsg] = useState('')

    const load = useCallback(async (quiet = false) => {
        if (!quiet) setLoading(true); else setRefreshing(true)
        try {
            const [sRes, lRes, rRes, cRes] = await Promise.all([
                fetch('/api/admin/waf'),
                fetch(`/api/admin/waf?view=logs&limit=${PAGE_SIZE}&offset=${logsPage * PAGE_SIZE}`),
                fetch('/api/admin/waf/rules'),
                fetch('/api/admin/waf/config'),
            ])
            const [s, l, r, c] = await Promise.all([
                sRes.ok ? sRes.json().catch(() => null) : null,
                lRes.ok ? lRes.json().catch(() => null) : null,
                rRes.ok ? rRes.json().catch(() => null) : null,
                cRes.ok ? cRes.json().catch(() => null) : null,
            ])

            if (s && !s.error) {
                setSummary(s)
            } else {
                setSummary({
                    recentLogs: [],
                    blockedIps: [],
                    threatStats: {},
                    topIps: [],
                    totalLogs24h: 0,
                    totalBlocked: 0,
                    error: s?.error || 'Erreur lors du chargement des statistiques du pare-feu'
                })
            }
            setLogs(l?.logs || [])
            setTotalLogs(l?.total || 0)
            setRules(r?.rules || [])
            setConfig(c?.config || null)
            setEditConfig(c?.config || {})
        } catch (err) {
            console.error('Error loading security data:', err)
        } finally {
            setLoading(false); setRefreshing(false)
        }
    }, [logsPage])

    useEffect(() => { load() }, [load])

    // ── Actions IPs ───────────────────────────────────────────
    // Lit l'erreur réelle de la route (sinon un 401/403/500 passait pour un succès).
    async function echec(res: Response, quoi: string) {
        if (res.ok) return false
        const d = await res.json().catch(() => ({}))
        annoncer(`${quoi} : ${d.error || `HTTP ${res.status}`}`)
        return true
    }

    async function unblockIp(ip: string) {
        const res = await fetch(`/api/admin/waf?ip=${encodeURIComponent(ip)}`, { method: 'DELETE' })
        await echec(res, `Déblocage de ${ip} impossible`)
        load(true)
    }
    async function blockIp() {
        if (!/^[\d.:a-f]+$/i.test(newIp.trim())) { setBlockMsg('Format IP invalide'); return }
        setBlocking(true); setBlockMsg('')
        const res = await fetch('/api/admin/waf', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ip: newIp.trim(), reason: newReason || 'Blocage manuel' }),
        })
        const d = await res.json()
        setBlockMsg(res.ok ? 'IP bloquée avec succès' : (d.error || 'Erreur'))
        setBlocking(false)
        if (res.ok) { setNewIp(''); setNewReason(''); load(true) }
    }

    // ── Test regex en live ────────────────────────────────────
    function testRegex(pattern: string, testStr = 'SELECT * FROM users WHERE 1=1') {
        try {
            const matched = new RegExp(pattern, 'i').test(testStr)
            setTestResult({ matched })
        } catch { setTestResult({ matched: false, error: 'Regex invalide' }) }
    }

    // ── Créer règle custom ────────────────────────────────────
    async function createRule() {
        if (!ruleForm.name || !ruleForm.pattern) { setRuleMsg('Nom et pattern requis'); return }
        setSavingRule(true); setRuleMsg('')
        const res = await fetch('/api/admin/waf/rules', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(ruleForm),
        })
        const d = await res.json()
        if (!res.ok) { setRuleMsg(d.error || 'Erreur'); setSavingRule(false); return }
        setRuleMsg('Règle créée avec succès')
        setRuleForm({ name: '', pattern: '', category: 'custom', description: '', severity: 2, targets: ['all'], enabled: true })
        setShowRuleForm(false)
        setSavingRule(false)
        setTestResult(null)
        load(true)
    }

    // ── Toggle règle ──────────────────────────────────────────
    async function toggleRule(rule: CustomRule) {
        const res = await fetch(`/api/admin/waf/rules/${rule.id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: !rule.enabled }),
        })
        await echec(res, 'Règle non modifiée')
        load(true)
    }

    // ── Supprimer règle ───────────────────────────────────────
    async function deleteRule(id: string) {
        if (!await confirmer('Supprimer définitivement cette règle du pare-feu ?')) return
        const res = await fetch(`/api/admin/waf/rules/${id}`, { method: 'DELETE' })
        await echec(res, 'Suppression de la règle impossible')
        load(true)
    }

    // ── Sauvegarder config ────────────────────────────────────
    async function saveConfig() {
        setSavingConfig(true); setConfigMsg('')
        const res = await fetch('/api/admin/waf/config', {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(editConfig),
        })
        const d = res.ok ? null : await res.json().catch(() => ({}))
        setConfigMsg(res.ok ? 'Configuration sauvegardée' : `Erreur de sauvegarde : ${d?.error || `HTTP ${res.status}`}`)
        setSavingConfig(false)
        load(true)
    }

    const filteredLogs = logSearch
        ? logs.filter(l => l.ip.includes(logSearch) || l.path.toLowerCase().includes(logSearch.toLowerCase()) || l.threat_type.includes(logSearch.toLowerCase()))
        : logs

    if (loading) return (
        <div className="flex items-center justify-center h-64">
            <RefreshCw className="w-8 h-8 text-panel-muted animate-spin" />
        </div>
    )

    return (
        <div className="space-y-6 p-6">
            {summary?.error && (
                <div className="bg-panel-surface border border-panel-border rounded-xl p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-panel-retard shrink-0 mt-0.5" />
                    <div>
                        <h3 className="text-panel-retard font-semibold text-sm">Erreur du pare-feu</h3>
                        <p className="text-panel-text text-sm mt-1">{summary.error}</p>
                    </div>
                </div>
            )}

            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-panel-badge border border-panel-border flex items-center justify-center">
                        <Shield className="w-5 h-5 text-panel-retard" />
                    </div>
                    <div>
                        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.01em] text-panel-heading">Sécurité du site</h1>
                        <p className="text-panel-muted text-sm">Moteur OWASP CRS · {summary?.totalLogs24h ?? 0} événements 24h · {summary?.totalBlocked ?? 0} IPs bloquées</p>
                    </div>
                </div>
                <button onClick={() => load(true)} disabled={refreshing}
                    className="flex items-center gap-2 px-4 py-2 bg-panel-alt border border-panel-border text-panel-text rounded-xl hover:bg-panel-alt transition-colors text-sm">
                    <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Actualiser
                </button>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                    { icon: AlertTriangle, label: 'Attaques 24h', value: summary?.totalLogs24h ?? 0 },
                    { icon: Ban,           label: 'IPs bloquées', value: summary?.totalBlocked ?? 0 },
                    { icon: BookOpen,      label: 'Règles OWASP', value: '500+' },
                    { icon: Zap,           label: 'Paranoia', value: `Niveau ${config?.paranoia_level ?? 1}` },
                ].map(({ icon: Icon, label, value }) => (
                    <div key={label} className="bg-panel-surface border border-panel-border rounded-xl p-4">
                        <div className="flex items-center gap-2 mb-2">
                            <Icon className="w-4 h-4 text-panel-muted" />
                            <span className="text-panel-muted text-xs">{label}</span>
                        </div>
                        <p className="text-2xl font-medium text-panel-heading">{value}</p>
                    </div>
                ))}
            </div>

            {/* Tabs */}
            <div className="flex gap-1 bg-panel-surface border border-panel-border rounded-xl p-1 flex-wrap">
                {([
                    { id: 'overview', label: 'Synthèse',    icon: Activity },
                    { id: 'logs',     label: 'Journal du pare-feu', icon: Clock },
                    { id: 'blocks',   label: 'IPs bloquées',icon: Ban },
                    { id: 'rules',    label: 'Règles custom',icon: BookOpen },
                    { id: 'config',   label: 'Configuration',icon: Settings },
                ] as const).map(({ id, label, icon: Icon }) => (
                    <button key={id} onClick={() => setTab(id)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${tab === id ? 'bg-panel-alt text-panel-heading' : 'text-panel-muted hover:text-panel-text'}`}>
                        <Icon className="w-3.5 h-3.5" />{label}
                    </button>
                ))}
            </div>

            {/* ══ OVERVIEW ══ */}
            {tab === 'overview' && summary && (
                <div className="grid lg:grid-cols-2 gap-6">
                    {/* Menaces par type */}
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                        <h2 className="text-panel-heading font-semibold mb-4 flex items-center gap-2">
                            <Activity className="w-4 h-4 text-panel-muted" /> Menaces par type (24h)
                        </h2>
                        <div className="space-y-3">
                            {Object.entries(summary.threatStats).sort((a, b) => b[1] - a[1]).map(([type, count]) => {
                                const max = Math.max(...Object.values(summary.threatStats), 1)
                                return (
                                    <div key={type} className="flex items-center gap-3">
                                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium w-36 text-center truncate ${THREAT_COLORS[type] || 'text-panel-muted bg-panel-badge border-panel-border'}`}>
                                            {THREAT_LABELS[type] || type}
                                        </span>
                                        <div className="flex-1 bg-panel-surface rounded-full h-2">
                                            <div className="h-2 rounded-full bg-panel-action transition-colors" style={{ width: `${(count / max) * 100}%` }} />
                                        </div>
                                        <span className="text-panel-heading font-mono text-sm w-8 text-right">{count}</span>
                                    </div>
                                )
                            })}
                            {Object.keys(summary.threatStats).length === 0 && (
                                <div className="flex items-center gap-2 text-panel-accent text-sm py-4">
                                    <CheckCircle2 className="w-4 h-4" /> Aucune menace détectée ces 24 dernières heures
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Top IPs */}
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                        <h2 className="text-panel-heading font-semibold mb-4 flex items-center gap-2">
                            <Globe className="w-4 h-4 text-panel-muted" /> IPs les plus actives (24h)
                        </h2>
                        <div className="space-y-2">
                            {summary.topIps.map(({ ip, count }) => (
                                <div key={ip} className="flex items-center justify-between bg-panel-surface rounded-lg px-3 py-2">
                                    <code className="text-panel-muted font-mono text-sm">{ip}</code>
                                    <div className="flex items-center gap-2">
                                        <span className="text-panel-text text-sm">{count} req.</span>
                                        <button onClick={() => { setNewIp(ip); setTab('blocks') }}
                                            className="text-panel-retard hover:text-panel-retard p-1 rounded hover:bg-panel-hover transition-colors" title="Bloquer">
                                            <Ban className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                            {summary.topIps.length === 0 && <p className="text-panel-muted text-sm">Aucune activité suspecte</p>}
                        </div>
                    </div>

                    {/* Derniers events */}
                    <div className="lg:col-span-2 bg-panel-surface border border-panel-border rounded-xl p-5">
                        <h2 className="text-panel-heading font-semibold mb-4 flex items-center gap-2">
                            <Clock className="w-4 h-4 text-panel-muted" /> Dernières menaces détectées
                        </h2>
                        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                            {summary.recentLogs.map(log => <LogRow key={log.id} log={log} />)}
                            {summary.recentLogs.length === 0 && <p className="text-panel-muted text-sm">Aucune menace récente</p>}
                        </div>
                    </div>
                </div>
            )}

            {/* ══ LOGS ══ */}
            {tab === 'logs' && (
                <div className="bg-panel-surface border border-panel-border rounded-xl p-5 space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="flex-1 relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-panel-muted" />
                            <input aria-label="Filtrer par IP, chemin, type de menace..." value={logSearch} onChange={e => setLogSearch(e.target.value)}
                                placeholder="Filtrer par IP, chemin, type de menace..."
                                className="w-full bg-panel-surface border border-panel-border rounded-lg pl-9 pr-4 py-2 text-sm text-panel-heading focus:outline-none focus:border-panel-accent transition-colors" />
                        </div>
                        <span className="text-panel-muted text-sm flex items-center gap-1">
                            <Filter className="w-4 h-4" /> {totalLogs} entrées
                        </span>
                    </div>
                    <div className="space-y-1 max-h-[500px] overflow-y-auto">
                        {filteredLogs.map(log => <LogRow key={log.id} log={log} detailed />)}
                        {filteredLogs.length === 0 && <p className="text-panel-muted text-sm py-4 text-center">Aucun résultat</p>}
                    </div>
                    {totalLogs > PAGE_SIZE && (
                        <div className="flex items-center justify-between pt-2 border-t border-panel-border">
                            <span className="text-panel-muted text-sm">
                                {logsPage * PAGE_SIZE + 1}–{Math.min((logsPage + 1) * PAGE_SIZE, totalLogs)} sur {totalLogs}
                            </span>
                            <div className="flex gap-1">
                                <button onClick={() => setLogsPage(p => Math.max(0, p - 1))} disabled={logsPage === 0}
                                    className="p-1.5 rounded-lg bg-panel-alt border border-panel-border text-panel-muted disabled:opacity-40 hover:bg-panel-alt transition-colors"
                                    aria-label="Page précédente">
                                    <ChevronLeft className="w-4 h-4" />
                                </button>
                                <button onClick={() => setLogsPage(p => p + 1)} disabled={(logsPage + 1) * PAGE_SIZE >= totalLogs}
                                    className="p-1.5 rounded-lg bg-panel-alt border border-panel-border text-panel-muted disabled:opacity-40 hover:bg-panel-alt transition-colors"
                                    aria-label="Page suivante">
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ══ BLOCKS ══ */}
            {tab === 'blocks' && (
                <div className="space-y-4">
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                        <h2 className="text-panel-heading font-semibold mb-4 flex items-center gap-2">
                            <Plus className="w-4 h-4 text-panel-muted" /> Bloquer une IP manuellement
                        </h2>
                        <div className="flex gap-3 flex-wrap">
                            <input aria-label="192.168.1.1" value={newIp} onChange={e => setNewIp(e.target.value)} placeholder="192.168.1.1"
                                className="bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-border-strong transition-colors w-48" />
                            <input aria-label="Raison (optionnel)" value={newReason} onChange={e => setNewReason(e.target.value)} placeholder="Raison (optionnel)"
                                className="flex-1 min-w-48 bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm focus:outline-none focus:border-panel-border-strong transition-colors" />
                            <button onClick={blockIp} disabled={blocking || !newIp}
                                className="flex items-center gap-2 bg-[var(--panel-danger)] hover:bg-[var(--panel-danger)] disabled:opacity-50 text-panel-on-action font-semibold px-4 py-2 rounded-lg text-sm transition-colors">
                                <Ban className="w-4 h-4" /> Bloquer
                            </button>
                        </div>
                        {blockMsg && <p className={`mt-2 text-sm ${blockMsg.includes('succès') ? 'text-panel-accent' : 'text-panel-retard'}`}>{blockMsg}</p>}
                    </div>
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                        <h2 className="text-panel-heading font-semibold mb-4 flex items-center gap-2">
                            <Ban className="w-4 h-4 text-panel-retard" /> IPs bloquées ({summary?.totalBlocked ?? 0})
                        </h2>
                        <div className="space-y-2">
                            {(summary?.blockedIps || []).map(block => (
                                <div key={block.id} className="flex items-center justify-between bg-panel-surface border border-panel-border rounded-xl px-4 py-3 flex-wrap gap-2">
                                    <div className="space-y-0.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <code className="text-panel-retard font-mono font-medium">{block.ip}</code>
                                            <span className={`text-xs px-2 py-0.5 rounded-full border ${block.blocked_by === 'auto' ? 'text-panel-muted bg-panel-badge border-panel-border' : 'text-panel-muted bg-panel-badge border-panel-border'}`}>
                                                {block.blocked_by === 'auto' ? 'Auto' : 'Manuel'}
                                            </span>
                                            <span className="text-xs text-panel-muted">{block.violation_count} {pluriel(block.violation_count, 'violation', 'violations')}</span>
                                        </div>
                                        <p className="text-panel-muted text-xs">{block.reason}</p>
                                        <p className="text-panel-muted text-xs"><Clock className="w-3 h-3 inline mr-1" />{formatDateTimeSafe(block.blocked_at)}</p>
                                    </div>
                                    <button onClick={() => unblockIp(block.ip)}
                                        className="flex items-center gap-1 text-panel-accent hover:text-panel-accent text-xs font-medium px-3 py-1.5 rounded-lg bg-panel-accent-soft hover:bg-panel-hover border border-panel-border-strong transition-colors">
                                        <Trash2 className="w-3.5 h-3.5" /> Débloquer
                                    </button>
                                </div>
                            ))}
                            {(summary?.blockedIps || []).length === 0 && <p className="text-panel-muted text-sm py-4 text-center">Aucune IP bloquée actuellement</p>}
                        </div>
                    </div>
                </div>
            )}

            {/* ══ RÈGLES CUSTOM ══ */}
            {tab === 'rules' && (
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <p className="text-panel-muted text-sm">{rules.length} {pluriel(rules.length, 'règle', 'règles')} custom · Les règles OWASP CRS intégrées (500+) sont toujours actives</p>
                        <button onClick={() => setShowRuleForm(v => !v)}
                            className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-semibold px-4 py-2 rounded-xl text-sm transition-colors">
                            <Plus className="w-4 h-4" /> Nouvelle règle
                        </button>
                    </div>

                    {/* Formulaire nouvelle règle */}
                    {showRuleForm && (
                        <div className="bg-panel-surface border border-panel-border-strong rounded-xl p-5 space-y-4">
                            <h2 className="text-panel-heading font-semibold">Créer une règle personnalisée</h2>
                            <div className="grid md:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-panel-muted text-xs mb-1 block">Nom *</label>
                                    <input aria-label="Nom" value={ruleForm.name} onChange={e => setRuleForm(f => ({ ...f, name: e.target.value }))}
                                        placeholder="ex: Blocage User-Agent custom"
                                        className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                                </div>
                                <div>
                                    <label className="text-panel-muted text-xs mb-1 block">Catégorie</label>
                                    <select value={ruleForm.category} onChange={e => setRuleForm(f => ({ ...f, category: e.target.value }))}
                                        className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                        aria-label="Catégorie de la règle">
                                        {['custom', 'sql_injection', 'xss', 'rce', 'scanner_detection', 'ssrf', 'lfi', 'rfi'].map(c => (
                                            <option key={c} value={c}>{THREAT_LABELS[c] || c}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="text-panel-muted text-xs mb-1 block">Pattern regex *</label>
                                <div className="flex gap-2">
                                    <input aria-label="ex: (?i)(malicious|badbot|scrapy)" value={ruleForm.pattern} onChange={e => { setRuleForm(f => ({ ...f, pattern: e.target.value })); setTestResult(null) }}
                                        placeholder="ex: (?i)(malicious|badbot|scrapy)"
                                        className="flex-1 bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading font-mono text-sm focus:outline-none focus:border-panel-accent" />
                                    <button onClick={() => testRegex(ruleForm.pattern)}
                                        className="px-3 py-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action text-sm rounded-lg transition-colors flex items-center gap-1">
                                        <Eye className="w-3.5 h-3.5" /> Tester
                                    </button>
                                </div>
                                {testResult && (
                                    <p className={`mt-1 text-xs flex items-center gap-1 ${testResult.error ? 'text-panel-retard' : testResult.matched ? 'text-panel-accent' : 'text-panel-muted'}`}>
                                        {testResult.error ? <><XCircle className="w-3 h-3" /> {testResult.error}</> :
                                         testResult.matched ? <><CheckCircle2 className="w-3 h-3" /> Pattern match sur la chaîne de test</> :
                                         <><EyeOff className="w-3 h-3" /> Pas de match sur la chaîne de test</>}
                                    </p>
                                )}
                            </div>

                            <div className="grid md:grid-cols-3 gap-4">
                                <div>
                                    <label className="text-panel-muted text-xs mb-1 block">Sévérité</label>
                                    <select value={ruleForm.severity} onChange={e => setRuleForm(f => ({ ...f, severity: parseInt(e.target.value) }))}
                                        className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                        aria-label="Sévérité de la règle">
                                        {Object.entries(SEV_LABELS).map(([v, { label }]) => (
                                            <option key={v} value={v}>{label} (+{6 - parseInt(v)} pts)</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-panel-muted text-xs mb-1 block">Cibles</label>
                                    <select value={ruleForm.targets[0]} onChange={e => setRuleForm(f => ({ ...f, targets: [e.target.value] }))}
                                        className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm focus:outline-none focus:border-panel-accent"
                                        aria-label="Cibles de la règle">
                                        {['all', 'url', 'query', 'body', 'userAgent', 'referer', 'cookie'].map(t => (
                                            <option key={t} value={t}>{t}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-panel-muted text-xs mb-1 block">Activée</label>
                                    <button onClick={() => setRuleForm(f => ({ ...f, enabled: !f.enabled }))}
                                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors w-full ${ruleForm.enabled ? 'bg-panel-accent-soft border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-muted'}`}>
                                        {ruleForm.enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                                        {ruleForm.enabled ? 'Activée' : 'Désactivée'}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="text-panel-muted text-xs mb-1 block">Description</label>
                                <input aria-label="Description" value={ruleForm.description} onChange={e => setRuleForm(f => ({ ...f, description: e.target.value }))}
                                    placeholder="Description de la règle (optionnel)"
                                    className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm focus:outline-none focus:border-panel-accent" />
                            </div>

                            {ruleMsg && <p className={`text-sm ${ruleMsg.includes('succès') ? 'text-panel-accent' : 'text-panel-retard'}`}>{ruleMsg}</p>}

                            <div className="flex gap-2">
                                <button onClick={createRule} disabled={savingRule || !ruleForm.name || !ruleForm.pattern}
                                    className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover disabled:opacity-50 text-panel-on-action font-semibold px-4 py-2 rounded-lg text-sm transition-colors">
                                    <Save className="w-4 h-4" /> {savingRule ? 'Création...' : 'Créer la règle'}
                                </button>
                                <button onClick={() => { setShowRuleForm(false); setRuleMsg(''); setTestResult(null) }}
                                    className="px-4 py-2 text-panel-muted hover:text-panel-text text-sm transition-colors">
                                    Annuler
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Liste des règles custom */}
                    <div className="space-y-2">
                        {rules.map(rule => (
                            <div key={rule.id} className={`border rounded-xl px-4 py-3 flex items-start justify-between gap-3 flex-wrap transition-opacity ${rule.enabled ? 'bg-panel-surface border-panel-border' : 'bg-panel-surface border-panel-border opacity-60'}`}>
                                <div className="space-y-1 flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-panel-heading font-medium text-sm">{rule.name}</span>
                                        <span className={`text-xs px-2 py-0.5 rounded-full border ${THREAT_COLORS[rule.category] || 'text-panel-muted bg-panel-badge border-panel-border'}`}>
                                            {THREAT_LABELS[rule.category] || rule.category}
                                        </span>
                                        <span className={`text-xs font-medium ${SEV_LABELS[rule.severity]?.color || 'text-panel-muted'}`}>
                                            {SEV_LABELS[rule.severity]?.label}
                                        </span>
                                    </div>
                                    <code className="text-panel-muted text-xs font-mono break-all">{rule.pattern}</code>
                                    {rule.description && <p className="text-panel-muted text-xs">{rule.description}</p>}
                                    <p className="text-panel-faint text-xs">Cibles: {Array.isArray(rule.targets) ? rule.targets.join(', ') : rule.targets}</p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button onClick={() => toggleRule(rule)}
                                        className={`p-1.5 rounded-lg border transition-colors ${rule.enabled ? 'text-panel-accent border-panel-border-strong bg-panel-accent-soft hover:bg-panel-hover' : 'text-panel-muted border-panel-border hover:bg-panel-alt'}`}
                                        title={rule.enabled ? 'Désactiver' : 'Activer'}>
                                        {rule.enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                                    </button>
                                    <button onClick={() => deleteRule(rule.id)}
                                        className="p-1.5 rounded-lg border border-panel-border text-panel-retard hover:bg-panel-hover transition-colors" title="Supprimer">
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                        {rules.length === 0 && (
                            <div className="text-center py-12 text-panel-muted">
                                <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-40" />
                                <p>Aucune règle custom. Les 500+ règles OWASP CRS sont actives par défaut.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ══ CONFIGURATION ══ */}
            {tab === 'config' && (
                <div className="space-y-5">
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-6 space-y-6">
                        <h2 className="text-panel-heading font-semibold flex items-center gap-2">
                            <Sliders className="w-4 h-4 text-panel-muted" /> Réglages du pare-feu
                        </h2>

                        {/* WAF activé */}
                        <div className="flex items-center justify-between py-3 border-b border-panel-border">
                            <div>
                                <p className="text-panel-heading font-medium">Pare-feu activé</p>
                                <p className="text-panel-muted text-sm">Désactivé, le pare-feu laisse tout passer</p>
                            </div>
                            <button onClick={() => setEditConfig(c => ({ ...c, enabled: c.enabled === 'false' ? 'true' : 'false' }))}
                                className={`flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-colors ${editConfig.enabled !== 'false' ? 'bg-panel-accent-soft border-panel-border-strong text-panel-accent' : 'bg-panel-surface border-panel-border text-panel-retard'}`}>
                                {editConfig.enabled !== 'false' ? <><ToggleRight className="w-5 h-5" /> Activé</> : <><ToggleLeft className="w-5 h-5" /> Désactivé</>}
                            </button>
                        </div>

                        {/* Niveau de paranoia */}
                        <div className="py-3 border-b border-panel-border">
                            <div className="flex items-center justify-between mb-3">
                                <div>
                                    <p className="text-panel-heading font-medium">Niveau de paranoia</p>
                                    <p className="text-panel-muted text-sm">Plus élevé = plus strict, plus de faux positifs potentiels</p>
                                </div>
                                <span className="text-panel-muted font-medium text-xl">
                                    {editConfig.paranoia_level ?? config?.paranoia_level ?? '1'}
                                </span>
                            </div>
                            <div className="grid grid-cols-4 gap-2">
                                {[1, 2, 3, 4].map(level => (
                                    <button key={level} onClick={() => setEditConfig(c => ({ ...c, paranoia_level: String(level) }))}
                                        className={`py-2 rounded-lg border text-sm font-medium transition-colors ${String(editConfig.paranoia_level ?? config?.paranoia_level) === String(level) ? 'bg-panel-action border-panel-accent text-panel-on-action' : 'bg-panel-surface border-panel-border text-panel-text hover:border-panel-border-strong'}`}>
                                        <div className="text-lg">{level}</div>
                                        <div className="text-xs opacity-70">{['Normal', 'Élevé', 'Strict', 'Paranoïa'][level - 1]}</div>
                                    </button>
                                ))}
                            </div>
                            <div className="mt-2 text-xs text-panel-muted space-y-0.5">
                                <p><strong className="text-panel-muted">Niveau 1</strong> : Règles essentielles (score ≥5 pour blocage)</p>
                                <p><strong className="text-panel-muted">Niveau 2</strong> : Règles renforcées (score ≥4)</p>
                                <p><strong className="text-panel-muted">Niveau 3</strong> : Règles strictes (score ≥3)</p>
                                <p><strong className="text-panel-muted">Niveau 4</strong> : Blocage dès le premier match</p>
                            </div>
                        </div>

                        {/* Pays bloqués */}
                        <div className="py-3 border-b border-panel-border">
                            <p className="text-panel-heading font-medium mb-1">Pays bloqués</p>
                            <p className="text-panel-muted text-sm mb-2">Codes ISO-3166 séparés par des virgules (ex: KP, IR, RU)</p>
                            <input aria-label="ex: KP, IR, RU"
                                value={(() => { try { return JSON.parse(editConfig.blocked_countries || config?.blocked_countries || '[]').join(', ') } catch { return '' } })()}
                                onChange={e => {
                                    const arr = e.target.value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
                                    setEditConfig(c => ({ ...c, blocked_countries: JSON.stringify(arr) }))
                                }}
                                placeholder="ex: KP, IR, RU"
                                className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-accent"
                            />
                        </div>

                        {/* IPs whitelistées */}
                        <div className="py-3 border-b border-panel-border">
                            <p className="text-panel-heading font-medium mb-1">Adresses IP exemptées du pare-feu</p>
                            <p className="text-panel-muted text-sm mb-2">Séparées par des virgules (ex: 1.2.3.4, 5.6.7.8)</p>
                            <input aria-label="ex: 1.2.3.4, 10.0.0.1"
                                value={(() => { try { return JSON.parse(editConfig.whitelisted_ips || config?.whitelisted_ips || '[]').join(', ') } catch { return '' } })()}
                                onChange={e => {
                                    const arr = e.target.value.split(',').map(s => s.trim()).filter(Boolean)
                                    setEditConfig(c => ({ ...c, whitelisted_ips: JSON.stringify(arr) }))
                                }}
                                placeholder="ex: 1.2.3.4, 10.0.0.1"
                                className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-accent"
                            />
                        </div>

                        {/* Chemins exemptés */}
                        <div className="py-3">
                            <p className="text-panel-heading font-medium mb-1">Chemins exemptés du pare-feu</p>
                            <p className="text-panel-muted text-sm mb-2">Séparés par des virgules (ex: /api/webhook, /api/cron)</p>
                            <input aria-label="ex: /api/webhooks/stripe, /api/cron"
                                value={(() => { try { return JSON.parse(editConfig.whitelisted_paths || config?.whitelisted_paths || '[]').join(', ') } catch { return '' } })()}
                                onChange={e => {
                                    const arr = e.target.value.split(',').map(s => s.trim()).filter(Boolean)
                                    setEditConfig(c => ({ ...c, whitelisted_paths: JSON.stringify(arr) }))
                                }}
                                placeholder="ex: /api/webhooks/stripe, /api/cron"
                                className="w-full bg-panel-surface border border-panel-border rounded-lg px-3 py-2 text-panel-heading text-sm font-mono focus:outline-none focus:border-panel-accent"
                            />
                        </div>

                        {configMsg && (
                            <p className={`text-sm font-medium ${configMsg.includes('sauvegardée') ? 'text-panel-accent' : 'text-panel-retard'}`}>
                                {configMsg}
                            </p>
                        )}

                        <button onClick={saveConfig} disabled={savingConfig}
                            className="flex items-center gap-2 bg-panel-action hover:bg-panel-action-hover disabled:opacity-50 text-panel-on-action font-medium px-6 py-2.5 rounded-xl transition-colors">
                            <Save className="w-4 h-4" /> {savingConfig ? 'Sauvegarde...' : 'Sauvegarder la configuration'}
                        </button>
                    </div>

                    {/* Info règles intégrées */}
                    <div className="bg-panel-surface border border-panel-border rounded-xl p-5">
                        <h2 className="text-panel-muted font-semibold mb-3 flex items-center gap-2">
                            <BookOpen className="w-4 h-4" /> Règles OWASP CRS intégrées
                        </h2>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                            {[
                                ['942xxx', 'SQL injection', '20 règles'],
                                ['941xxx', 'XSS', '16 règles'],
                                ['930xxx', 'LFI', '5 règles'],
                                ['931xxx', 'RFI', '3 règles'],
                                ['932xxx', 'RCE/OS Command', '9 règles'],
                                ['933xxx', 'PHP injection', '4 règles'],
                                ['934xxx', 'Node.js/SSRF', '8 règles'],
                                ['913xxx', 'Scanners', '5 règles'],
                                ['920xxx', 'Protocole', '4 règles'],
                                ['921xxx', 'HTTP smuggling', '2 règles'],
                                ['943xxx', 'Session', '1 règle'],
                                ['951xxx', 'Data leakage', '2 règles'],
                            ].map(([id, name, count]) => (
                                <div key={id} className="bg-panel-surface rounded-lg p-3">
                                    <code className="text-panel-muted text-xs">{id}</code>
                                    <p className="text-panel-heading text-xs font-medium mt-0.5">{name}</p>
                                    <p className="text-panel-muted text-xs">{count}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

// ── Composant LogRow ───────────────────────────────────────────
function LogRow({ log, detailed = false }: { log: WafLog; detailed?: boolean }) {
    const colorClass = THREAT_COLORS[log.threat_type] || 'text-panel-muted bg-panel-badge border-panel-border'
    return (
        <div className="flex items-center gap-2 bg-panel-surface rounded-lg px-3 py-1.5 text-xs flex-wrap">
            <span className={`px-2 py-0.5 rounded-full border font-medium whitespace-nowrap shrink-0 ${colorClass}`}>
                {THREAT_LABELS[log.threat_type] || log.threat_type}
            </span>
            <code className="text-panel-muted font-mono whitespace-nowrap">{log.ip}</code>
            {log.score > 0 && <span className="text-panel-retard font-mono">+{log.score}pts</span>}
            <span className="text-panel-muted truncate flex-1 min-w-0">{log.path}</span>
            {detailed && log.threat_detail && (
                <span className="text-panel-muted truncate max-w-xs hidden lg:block">{log.threat_detail}</span>
            )}
            <span className="text-panel-faint whitespace-nowrap shrink-0">
                {formatTimeSafe(log.created_at)}
            </span>
        </div>
    )
}
