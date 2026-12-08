'use client';

import { useState, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { DocType } from '@/lib/genealogy/types';
import { EXPIRABLE_DOC_TYPES } from '@/lib/genealogy/expiry';
import { Upload, WarningCircle as AlertCircle, CircleNotch as Loader2 } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { annoncer } from '@/components/panel/Retours'

const DOC_TYPES: { value: DocType; label: string }[] = [
  { value: 'birth_certificate', label: 'Extrait de naissance' },
  { value: 'death_certificate', label: 'Acte de décès' },
  { value: 'marriage_certificate', label: 'Acte de mariage' },
  { value: 'family_book', label: 'Livret de famille' },
  { value: 'identity', label: "Pièce d'identité" },
  { value: 'address_proof', label: 'Justificatif de domicile' },
  { value: 'profession_proof', label: 'Preuve de profession' },
  { value: 'criminal_record', label: 'Casier judiciaire' },
  { value: 'afro_descent_proof', label: "Preuve d'afro-descendance" },
  { value: 'notarial_act', label: 'Acte notarial' },
  { value: 'military_act', label: 'Acte militaire' },
  { value: 'baptism_certificate', label: 'Acte de baptême' },
  { value: 'notoriety_act', label: 'Acte de notoriété' },
  { value: 'slave_register', label: "Registre d'esclaves / Matricule" },
  { value: 'census_record', label: 'Recensement / Liste électorale' },
  { value: 'custom_certificate', label: 'Certificat de coutume' },
  { value: 'historical_identity', label: "Pièce d'identité historique" },
  { value: 'other', label: 'Autre document historique' },
];

interface DocumentUploaderProps {
  treeId: string;
  personId: string | null;
  onUploaded?: () => void;
}

export default function DocumentUploader({
  treeId,
  personId,
  onUploaded,
}: DocumentUploaderProps) {
  const [docType, setDocType] = useState<DocType>('birth_certificate');
  const [issuedDate, setIssuedDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function uploadFile(file: File) {
    if (!file) return;
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Utilisateur non authentifié');

      const path = `${user.id}/${treeId}/${Date.now()}_${file.name}`;
      
      // Upload file directly to genealogia-docs bucket
      const { error: upErr } = await supabase.storage
        .from('genealogia-docs')
        .upload(path, file);
      if (upErr) throw upErr;

      // Create signed URL for secure temporal access
      const { data: signed } = await supabase.storage
        .from('genealogia-docs')
        .createSignedUrl(path, 60 * 60 * 24 * 7); // Valid for 7 days

      const isExpirable = EXPIRABLE_DOC_TYPES.includes(docType);

      // Insert record inside documents table
      const { error: insErr } = await supabase.from('genealogy_documents').insert({
        user_id: user.id,
        tree_id: treeId,
        person_id: personId,
        doc_type: docType,
        title: file.name,
        file_path: path,
        file_url: signed?.signedUrl ?? null,
        issued_date: issuedDate || null,
        expires_check: isExpirable,
      });
      if (insErr) throw insErr;

      onUploaded?.();
      annoncer('Document téléversé et enregistré avec succès ! ');
      
      // Reset inputs
      setIssuedDate('');
    } catch (err: any) {
      console.error(err);
      annoncer('Erreur lors du transfert : ' + err.message);
    } finally {
      setLoading(false);
    }
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      uploadFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      uploadFile(e.target.files[0]);
    }
  };

  const onButtonClick = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="space-y-4">
      {/* Configuration row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-panel-muted mb-1.5 block  ">
            Type de Pièce
          </label>
          <div className="relative">
            <select
              className="w-full bg-panel-surface border border-panel-border rounded-xl py-2.5 px-3 text-panel-heading text-xs focus:outline-none focus:border-panel-accent"
              value={docType}
              onChange={e => setDocType(e.target.value as DocType)}
            >
              {DOC_TYPES.map(d => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-panel-muted mb-1.5 block  ">
            Date de délivrance / émission
          </label>
          <div className="relative flex items-center">
            <input
              type="date"
              className="w-full bg-panel-surface border border-panel-border rounded-xl py-2 px-3 text-panel-heading text-xs focus:outline-none focus:border-panel-accent placeholder:text-panel-faint"
              value={issuedDate}
              onChange={e => setIssuedDate(e.target.value)}
              title="Date d'émission de la pièce"
            />
          </div>
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        onClick={onButtonClick}
        className={cn(
          "border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer transition-colors duration-300 min-h-[140px]",
          dragActive
            ? "border-panel-accent bg-panel-badge"
            : "border-panel-border bg-panel-badge hover:bg-panel-hover hover:border-panel-border"
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          multiple={false}
          onChange={handleChange}
          accept="image/*,application/pdf"
          disabled={loading}
        />

        {loading ? (
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="animate-spin text-panel-accent" size={28} />
            <p className="text-xs font-medium text-panel-muted  ">Téléversement en cours…</p>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center">
            <div className="w-10 h-10 rounded-full bg-panel-badge flex items-center justify-center mb-3 text-panel-muted group-hover:text-panel-heading transition-colors">
              <Upload size={18} />
            </div>
            
            <p className="text-xs font-medium text-panel-heading mb-1">
              Glissez votre fichier ici, ou <span className="text-panel-accent underline underline-offset-4">parcourez</span>
            </p>
            <p className="text-xs text-panel-muted font-medium">
              Formats acceptés : PDF, PNG, JPG (Max 15 Mo)
            </p>
          </div>
        )}
      </div>

      {/* Requirements alerts */}
      {EXPIRABLE_DOC_TYPES.includes(docType) && (
        <div className="flex items-start gap-2 bg-panel-surface border border-panel-border p-3 rounded-xl">
          <AlertCircle size={14} className="text-panel-accent mt-0.5 shrink-0" />
          <p className="text-xs text-panel-muted font-medium leading-relaxed">
            <strong className="text-panel-accent">Règle de validité :</strong> Ce type de document doit impérativement dater de <strong className="text-panel-accent">moins de 3 mois</strong> pour être accepté dans le dossier officiel. Veuillez indiquer la date d&apos;émission correcte.
          </p>
        </div>
      )}
    </div>
  );
}
