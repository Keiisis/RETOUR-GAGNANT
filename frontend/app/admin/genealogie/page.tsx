'use client';

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { Person, DocumentItem, Tree } from '@/lib/genealogy/types';
import { buildAllReports, detectInconsistencies, buildResearchHints } from '@/lib/genealogy/engine';
import DossierProgress from '@/components/admin/genealogy/DossierProgress';
import SmartAlerts from '@/components/admin/genealogy/SmartAlerts';
import ResearchAssistant from '@/components/admin/genealogy/ResearchAssistant';
import DocumentUploader from '@/components/admin/genealogy/DocumentUploader';
import PersonForm from '@/components/admin/genealogy/PersonForm';
import { GitFork, Pulse as Activity, CircleNotch as Loader2, Plus, MagnifyingGlass as Search, Trash as Trash2, User, Globe, FileText, ArrowClockwise as RefreshCw, CaretLeft as ChevronLeft, Link as Link2, UserCircleCheck as UserCheck, Eye } from '@phosphor-icons/react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { annoncer, confirmer } from '@/components/panel/Retours'

interface UserProfile {
  id: string;
  full_name: string | null;
  email: string | null;
}

export default function AdminGenealogyPage() {
  const [trees, setTrees] = useState<Tree[]>([]);
  const [selectedTree, setSelectedTree] = useState<Tree | null>(null);
  const [persons, setPersons] = useState<Person[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null);
  const [presetRole, setPresetRole] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Creation States
  const [newClient, setNewClient] = useState({
    first_name: '',
    last_name: '',
    email: '',
    tree_name: '',
    user_id: ''
  });
  const [creating, setCreating] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Fetch all trees and user profiles
  const loadAllTrees = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const [treesRes, profilesRes, comptes] = await Promise.all([
        supabase.from('trees').select('*').order('created_at', { ascending: false }),
        supabase.from('user_profiles').select('id, full_name, email').order('full_name', { ascending: true }),
        fetch('/api/genealogie/affecter').then(async r => ({ ok: r.ok, ...(await r.json().catch(() => ({}))) }))
      ]);

      if (treesRes.error) throw treesRes.error;
      if (profilesRes.error) throw profilesRes.error;

      setTrees(treesRes.data || []);
      /* Les clients d'abord (client_profiles), puis l'équipe ; un même compte n'apparaît qu'une fois. */
      const clients: UserProfile[] = comptes.comptes || [];
      const vus = new Set(clients.map(c => c.id));
      setUserProfiles([...clients, ...(profilesRes.data || []).filter(p => !vus.has(p.id))]);
      if (!comptes.ok) annoncer('La liste des clients ne se charge pas : vous ne pourrez pas relier un arbre pour le moment.');
    } catch (err: any) {
      console.error(err);
      annoncer('Erreur lors du chargement des arbres : ' + err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAllTrees();
  }, [loadAllTrees]);

  // Load persons and documents for the selected tree
  const loadTreeDetails = useCallback(async (tree: Tree, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [personsRes, docsRes] = await Promise.all([
        supabase.from('persons').select('*').eq('tree_id', tree.id),
        supabase.from('genealogy_documents').select('*').eq('tree_id', tree.id)
      ]);

      if (personsRes.error) throw personsRes.error;
      if (docsRes.error) throw docsRes.error;

      setPersons(personsRes.data || []);
      setDocuments(docsRes.data || []);
      
      // Update selected person ref
      if (selectedPerson) {
        const updatedSelected = (personsRes.data || []).find(p => p.id === selectedPerson.id);
        setSelectedPerson(updatedSelected || null);
      }
    } catch (err: any) {
      console.error(err);
      annoncer('Erreur chargement détails arbre : ' + err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedPerson]);

  const handleSelectTree = (tree: Tree) => {
    setSelectedTree(tree);
    setSelectedPerson(null);
    setPresetRole(null);
    loadTreeDetails(tree);
  };

  const handleBackToList = () => {
    setSelectedTree(null);
    setPersons([]);
    setDocuments([]);
    setSelectedPerson(null);
    loadAllTrees(true);
  };

  /** Relie l'arbre au compte par le serveur, qui prévient aussi le client dans l'application. */
  const affecter = async (treeId: string, userId: string | null) => {
    const res = await fetch('/api/genealogie/affecter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tree_id: treeId, user_id: userId })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Le compte n’a pas pu être relié à cet arbre.');
  };

  // Create new Tree/Client
  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClient.first_name || !newClient.last_name) {
      annoncer('Veuillez saisir le nom et prénom du client.');
      return;
    }
    setCreating(true);
    try {
      const treeName = newClient.tree_name || `Arbre de ${newClient.first_name} ${newClient.last_name}`;
      const payload: any = {
        name: treeName,
        client_first_name: newClient.first_name,
        client_last_name: newClient.last_name,
        client_email: newClient.email || null
      };

      const { data: tree, error: treeErr } = await supabase
        .from('trees')
        .insert(payload)
        .select()
        .single();

      if (treeErr) throw treeErr;

      // Create 'self' person record automatically inside tree
      const { error: pErr } = await supabase.from('persons').insert({
        tree_id: tree.id,
        first_name: newClient.first_name,
        last_name: newClient.last_name,
        is_self: true,
        relation_role: 'self'
      });

      if (pErr) throw pErr;
      if (newClient.user_id) await affecter(tree.id, newClient.user_id);

      annoncer('Arbre client créé avec succès ! ');
      setNewClient({ first_name: '', last_name: '', email: '', tree_name: '', user_id: '' });
      setShowCreateForm(false);
      loadAllTrees(true);
    } catch (err: any) {
      annoncer('Erreur création client : ' + err.message);
    } finally {
      setCreating(false);
    }
  };

  // Delete Tree
  const handleDeleteTree = async (id: string, name: string) => {
    if (!await confirmer(`Voulez-vous vraiment supprimer définitivement l'arbre "${name}" ? Cette action est irréversible.`)) return;
    try {
      const { error } = await supabase.from('trees').delete().eq('id', id);
      if (error) throw error;
      annoncer('Arbre supprimé avec succès.');
      loadAllTrees(true);
    } catch (err: any) {
      annoncer('Erreur : ' + err.message);
    }
  };

  // Link user account to Tree
  const handleLinkUser = async (userId: string) => {
    if (!selectedTree) return;
    try {
      await affecter(selectedTree.id, userId || null);

      annoncer(userId ? 'Compte associé. Le client est prévenu dans l’application.' : 'Compte détaché de l’arbre.');
      setSelectedTree({ ...selectedTree, user_id: userId || null });
      loadTreeDetails({ ...selectedTree, user_id: userId || null }, true);
    } catch (err: any) {
      annoncer('Erreur association : ' + err.message);
    }
  };

  const handleAddRelative = (role?: string) => {
    setSelectedPerson(null);
    setPresetRole(role || null);
  };

  const handleSelectPerson = (person: Person) => {
    setPresetRole(null);
    setSelectedPerson(person);
  };

  const handleCancelEdit = () => {
    setSelectedPerson(null);
    setPresetRole(null);
  };

  const deletePerson = async (id: string) => {
    if (!await confirmer('Voulez-vous vraiment retirer ce parent de l\'arbre ?')) return;
    try {
      const { error } = await supabase.from('persons').delete().eq('id', id);
      if (error) throw error;
      
      annoncer('Parent retiré avec succès ');
      setSelectedPerson(null);
      if (selectedTree) loadTreeDetails(selectedTree, true);
    } catch (err: any) {
      annoncer('Erreur : ' + err.message);
    }
  };

  const reports = buildAllReports(persons, documents);
  const inconsistencies = detectInconsistencies(persons);
  const hints = buildResearchHints(persons);

  const allAlerts = [
    ...reports.afro_descendance.alerts,
    ...reports.ancetre_esclavage.alerts,
    ...inconsistencies,
  ];

  const filteredTrees = trees.filter(t => {
    const fullName = `${t.client_first_name || ''} ${t.client_last_name || ''} ${t.name}`.toLowerCase();
    const email = (t.client_email || '').toLowerCase();
    const query = searchQuery.toLowerCase();
    return fullName.includes(query) || email.includes(query);
  });

  if (loading && trees.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="animate-spin text-panel-accent" size={36} />
      </div>
    );
  }

  return (
    <div className="space-y-6 md:space-y-8 animate-in fade-in duration-500">
      
      {/* Header sections */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-panel-accent">
            <GitFork size={18} className="" />
            <span className="text-xs font-medium  ">Dashboard Plan de composition de Famille</span>
          </div>
          <h2 className="text-3xl md:text-5xl font-medium text-panel-heading font-heading tracking-tight leading-none">
            PLAN DE <span className="text-panel-heading">Composition de famille</span>
          </h2>
          <p className="text-panel-muted max-w-xl font-medium text-sm">
            {selectedTree 
              ? `Gestion du plan de composition de famille de ${selectedTree.client_first_name} ${selectedTree.client_last_name}.`
              : "Reconstituez les lignées ancestrales des clients. Suivez et validez les pièces administratives d'état civil."
            }
          </p>
        </div>

        <div className="flex items-center gap-6 admin-card border p-4 rounded-xl ">
          {selectedTree && (
            <button
              onClick={handleBackToList}
              className="flex items-center gap-2 admin-btn-ghost font-medium text-xs px-4 py-2.5 rounded-2xl transition-colors"
            >
              <ChevronLeft size={14} /> Retour à la liste
            </button>
          )}

          <div className="flex flex-col text-right">
            <span className="text-xs text-panel-muted  font-medium  mb-1">Actualiser</span>
            <button
              onClick={() => selectedTree ? loadTreeDetails(selectedTree) : loadAllTrees(true)}
              disabled={refreshing}
              className="flex items-center gap-2 text-panel-heading hover:text-panel-accent font-mono text-xs transition-colors"
            >
              <RefreshCw size={12} className={refreshing ? "animate-spin text-panel-accent" : "text-panel-accent"} />
              {refreshing ? 'Sync...' : 'Synchronisé'}
            </button>
          </div>
        </div>
      </div>

      {!selectedTree ? (
        // ========================================== LIST VIEW ==========================================
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 admin-card border p-4 rounded-xl ">
            <div className="relative w-full sm:w-80">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-panel-muted" />
              <input aria-label="Rechercher un client..."
                type="text"
                placeholder="Rechercher un client..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full admin-input border rounded-xl py-2 pl-10 pr-3 text-xs"
              />
            </div>
            
            <button
              onClick={() => setShowCreateForm(!showCreateForm)}
              className="flex items-center gap-2 bg-panel-action text-panel-on-action font-medium text-xs px-5 py-3 rounded-2xl   transition-transform shrink-0"
            >
              <Plus size={14} /> CRÉER UN ARBRE CLIENT
            </button>
          </div>

          {showCreateForm && (
            <motion.form 
              initial={{ opacity: 0, y: -10 }} 
              animate={{ opacity: 1, y: 0 }}
              onSubmit={handleCreateClient}
              className="admin-card-alt border p-6 rounded-xl space-y-4 max-w-2xl"
            >
              <h3 className="text-sm font-medium   border-b pb-2" style={{ color: 'var(--panel-text-heading)', borderColor: 'var(--panel-border)' }}>
                Nouveau Client Plan de composition de Famille
              </h3>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-panel-muted   block mb-1">Prénom client</label>
                  <input aria-label="Prénom Client"
                    type="text"
                    required
                    value={newClient.first_name}
                    onChange={e => setNewClient({ ...newClient, first_name: e.target.value })}
                    className="w-full admin-input border rounded-xl py-2 px-3 text-xs"
                    placeholder="ex: Nathalie"
                  />
                </div>
                <div>
                  <label className="text-xs text-panel-muted   block mb-1">Nom client</label>
                  <input aria-label="Nom Client"
                    type="text"
                    required
                    value={newClient.last_name}
                    onChange={e => setNewClient({ ...newClient, last_name: e.target.value })}
                    className="w-full admin-input border rounded-xl py-2 px-3 text-xs"
                    placeholder="ex: Martin"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-panel-muted   block mb-1">Email de contact</label>
                  <input aria-label="Email de contact"
                    type="email"
                    value={newClient.email}
                    onChange={e => setNewClient({ ...newClient, email: e.target.value })}
                    className="w-full admin-input border rounded-xl py-2 px-3 text-xs"
                    placeholder="ex: nathalie.martin@example.com"
                  />
                </div>
                <div>
                  <label className="text-xs text-panel-muted   block mb-1">{"Nom de l'arbre (Optionnel)"}</label>
                  <input aria-label="ex: Arbre de la Famille Martin"
                    type="text"
                    value={newClient.tree_name}
                    onChange={e => setNewClient({ ...newClient, tree_name: e.target.value })}
                    className="w-full admin-input border rounded-xl py-2 px-3 text-xs"
                    placeholder="ex: Arbre de la Famille Martin"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-panel-muted   block mb-1">Associer à un compte utilisateur du site (Optionnel)</label>
                <select
                  value={newClient.user_id}
                  onChange={e => setNewClient({ ...newClient, user_id: e.target.value })}
                  className="w-full admin-input border rounded-xl py-2 px-3 text-xs"
                  aria-label="Associer à un compte utilisateur"
                >
                  <option value="">-- Ne pas associer pour le moment --</option>
                  {userProfiles.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || 'Utilisateur'} ({u.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3 justify-end pt-2 border-t border-panel-border">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-4 py-2 admin-btn-ghost rounded-xl text-xs font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action rounded-xl text-xs font-medium   disabled:opacity-50"
                >
                  {creating ? 'Création...' : "Créer l'arbre"}
                </button>
              </div>
            </motion.form>
          )}

          {/* Grid Layout of clients */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTrees.map(t => {
              const displayName = t.client_first_name 
                ? `${t.client_first_name} ${t.client_last_name}`
                : t.name;

              return (
                <div 
                  key={t.id}
                  className="admin-card  border hover:border-panel-border-strong p-5 rounded-[2rem] space-y-4 relative group overflow-hidden transition-colors duration-300"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-panel-accent-soft blur-3xl pointer-events-none" />
                  
                  <div className="flex justify-between items-start">
                    <div className="space-y-1">
                      <h4 className="text-base font-medium text-panel-heading leading-tight truncate max-w-[200px]">
                        {displayName}
                      </h4>
                      <p className="text-xs text-panel-muted font-medium">
                        {t.client_email || 'Pas d\'adresse email'}
                      </p>
                    </div>

                    <button
                      onClick={() => handleDeleteTree(t.id, displayName)}
                      title="Supprimer cet arbre"
                      className="p-2 rounded-xl bg-panel-badge hover:bg-panel-hover text-panel-retard opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="border-t border-panel-border pt-3 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-panel-muted   font-medium">Nom arbre</span>
                      <span className="text-panel-text font-mono font-medium">{t.name}</span>
                    </div>

                    <div className="flex justify-between items-center text-xs">
                      <span className="text-panel-muted   font-medium">Compte associé</span>
                      {t.user_id ? (
                        <span className="text-panel-accent font-medium flex items-center gap-1">
                          <UserCheck size={10} /> Lié
                        </span>
                      ) : (
                        <span className="text-panel-muted font-medium flex items-center gap-1">
                          <Link2 size={10} /> Non lié
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => handleSelectTree(t)}
                      className="flex-1 flex items-center justify-center gap-2 admin-btn-ghost hover:border-panel-border-strong font-medium text-xs py-2.5 rounded-xl transition-colors"
                    >
                      <Activity size={12} className="text-panel-accent" /> Analyser
                    </button>
                    
                    <Link
                      href={`/admin/genealogie/arbre?id=${t.id}`}
                      className="flex-1 flex items-center justify-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs py-2.5 rounded-xl transition-colors "
                    >
                      <Eye size={12} /> Visualiser
                    </Link>
                  </div>
                </div>
              );
            })}

            {filteredTrees.length === 0 && (
              <div className="col-span-full py-16 admin-card rounded-[2.5rem] border border-dashed text-center">
                <Globe size={28} className="text-panel-faint mx-auto mb-3" />
                <p className="text-sm font-medium text-panel-heading">Aucun plan de composition de famille trouvé</p>
                <p className="text-xs text-panel-muted mt-1">Créez un nouvel arbre ou ajustez vos critères de recherche.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        // ========================================== DETAILS VIEW ==========================================
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left panel: Info and Association */}
          <div className="lg:col-span-4 space-y-4">
            <div className="admin-card border p-6 rounded-[2rem] space-y-4 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-panel-badge blur-3xl pointer-events-none" />
              
              <h3 className="text-sm font-medium text-panel-heading   border-b border-panel-border pb-2">
                Fiche Client
              </h3>
              
              <div className="space-y-3 font-medium">
                <div>
                  <span className="text-xs text-panel-muted   font-medium">Prénom & nom</span>
                  <p className="text-sm font-medium text-panel-heading mt-0.5">
                    {selectedTree.client_first_name || '-'} {selectedTree.client_last_name || '-'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-panel-muted   font-medium">Email de contact</span>
                  <p className="text-sm font-medium text-panel-heading mt-0.5">
                    {selectedTree.client_email || 'Non renseigné'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-panel-muted   font-medium">{"Nom de l'arbre"}</span>
                  <p className="text-sm font-medium text-panel-heading mt-0.5">{selectedTree.name}</p>
                </div>
              </div>

              {/* Association Form */}
              <div className="border-t border-panel-border pt-4 space-y-2">
                <span className="text-xs text-panel-muted   font-medium block">Lien de compte utilisateur</span>
                <select
                  value={selectedTree.user_id || ''}
                  onChange={e => handleLinkUser(e.target.value)}
                  className="w-full admin-input border rounded-xl py-2 px-3 text-xs"
                  aria-label="Lien de compte utilisateur"
                >
                  <option value="">-- Non lié (hors ligne) --</option>
                  {userProfiles.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || 'Utilisateur'} ({u.email})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-panel-faint leading-normal">
                  Une fois lié, le client pourra voir son plan de composition de famille en temps réel depuis son espace membre.
                </p>
              </div>

              <div className="pt-2">
                <Link
                  href={`/admin/genealogie/arbre?id=${selectedTree.id}`}
                  className="w-full flex items-center justify-center gap-2 bg-panel-action hover:bg-panel-action-hover text-panel-on-action font-medium text-xs py-3 rounded-xl transition-colors "
                >
                  <Eye size={14} /> {"Visualiser l'arbre complet"}
                </Link>
              </div>
            </div>

            <DossierProgress report={reports.afro_descendance} />
            <DossierProgress report={reports.ancetre_esclavage} />
          </div>

          {/* Middle: Smart Alerts & Reports */}
          <div className="lg:col-span-4 space-y-4">
            <SmartAlerts alerts={allAlerts} onAlertClick={handleAddRelative} />
            <ResearchAssistant hints={hints} />
          </div>

          {/* Right: Selected Person Docs & Editing Forms */}
          <div className="lg:col-span-4 space-y-4">
            {selectedPerson ? (
              <div className="admin-card border p-6 rounded-[2rem] space-y-4 relative overflow-hidden animate-in slide-in-from-right duration-300">
                <div className="absolute -right-6 -top-6 w-24 h-24 bg-panel-badge rounded-full pointer-events-none flex items-center justify-center">
                  <User size={36} className="text-panel-muted" />
                </div>
                
                <div className="flex justify-between items-start border-b border-panel-border pb-3">
                  <div>
                    <p className="text-xs font-medium text-panel-heading   font-mono">
                      FICHE ACTIVE
                    </p>
                    <h3 className="text-base font-medium text-panel-heading font-heading mt-1">
                      {selectedPerson.first_name || '-'} {selectedPerson.last_name || '-'}
                    </h3>
                  </div>
                  
                  <button
                    onClick={() => deletePerson(selectedPerson.id)}
                    title="Retirer cette personne de l'arbre"
                    className="p-2 rounded-xl bg-panel-surface text-panel-retard border border-panel-border hover:bg-panel-hover transition-colors shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-panel-muted  ">
                    Déposer une pièce justificative
                  </p>
                  <DocumentUploader 
                    treeId={selectedTree.id} 
                    personId={selectedPerson.id} 
                    onUploaded={() => loadTreeDetails(selectedTree, true)} 
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-panel-border">
                  <p className="text-xs font-medium text-panel-muted  ">
                    Pièces Jointes Validées
                  </p>
                  
                  {documents.filter(d => d.person_id === selectedPerson.id).length > 0 ? (
                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto scrollbar-premium pr-1">
                      {documents.filter(d => d.person_id === selectedPerson.id).map(d => (
                        <div 
                          key={d.id} 
                          className="flex items-center justify-between p-2.5 rounded-xl admin-card-alt border hover:bg-[var(--panel-surface-hover)] transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText size={12} className="text-panel-accent shrink-0" />
                            <a 
                              href={d.file_url ?? '#'} 
                              target="_blank" 
                              rel="noreferrer"
                              className="text-xs font-medium text-panel-text truncate hover:text-panel-accent hover:underline transition-colors"
                            >
                              {d.title || 'Document'}
                            </a>
                          </div>
                          <span className="text-xs font-mono font-medium text-panel-faint bg-panel-badge border border-panel-border px-2 py-0.5 rounded-full shrink-0">
                            {d.doc_type}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-panel-faint italic py-2">
                      Aucun document justificatif téléversé pour le moment.
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            <PersonForm 
              treeId={selectedTree.id} 
              persons={persons}
              onSaved={() => loadTreeDetails(selectedTree, true)} 
              presetRole={presetRole}
              selectedPerson={selectedPerson}
              onCancelEdit={handleCancelEdit}
            />
          </div>

        </div>
      )}
    </div>
  );
}
