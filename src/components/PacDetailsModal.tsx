import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  Phone,
  Mail,
  MessageCircle,
  Copy,
  Check,
  Edit3,
  Plus,
  Trash2,
  UserPlus,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Users
} from 'lucide-react';
import {
  PAC_CONTACT_ROLES,
  PacContact,
  PacRecord,
  formatCNPJMask,
  formatPhoneBR,
  buildWhatsAppHref,
  buildTelHref,
  sanitizePacContacts
} from '../types/pac';

interface PacDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  pac: PacRecord | null;
  fallbackPacName?: string;
  initialMode?: 'view' | 'edit';
  canEdit: boolean;
  onSave: (payload: {
    id?: string;
    name: string;
    razaoSocial: string;
    cnpj: string;
    contacts: PacContact[];
  }) => Promise<PacRecord | void>;
}

interface EditableContactRow {
  id: string;
  name: string;
  roleSelect: string; // one of PAC_CONTACT_ROLES or 'Outro'
  customRole: string;
  phone: string;
  email: string;
}

const PREDEFINED_SET = new Set<string>(PAC_CONTACT_ROLES);

function toEditableRows(contacts?: PacContact[]): EditableContactRow[] {
  return sanitizePacContacts(contacts).map((c) => {
    const isPredefined = PREDEFINED_SET.has(c.role);
    return {
      id: c.id,
      name: c.name,
      roleSelect: isPredefined ? c.role : 'Outro',
      customRole: isPredefined ? '' : c.role,
      phone: c.phone,
      email: c.email
    };
  });
}

function createEmptyContactRow(): EditableContactRow {
  return {
    id: `ct_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    roleSelect: 'Administrativo',
    customRole: '',
    phone: '',
    email: ''
  };
}

export default function PacDetailsModal({
  isOpen,
  onClose,
  pac,
  fallbackPacName = '',
  initialMode = 'view',
  canEdit,
  onSave
}: PacDetailsModalProps) {
  const [mode, setMode] = useState<'view' | 'edit'>(initialMode);
  const [name, setName] = useState('');
  const [razaoSocial, setRazaoSocial] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [contactRows, setContactRows] = useState<EditableContactRow[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const effectiveMode = initialMode === 'edit' && canEdit ? 'edit' : 'view';
    setMode(effectiveMode);
    setName(pac?.name || fallbackPacName || '');
    setRazaoSocial(pac?.razaoSocial || '');
    setCnpj(pac?.cnpj ? formatCNPJMask(pac.cnpj) : '');
    const rows = toEditableRows(pac?.contacts);
    setContactRows(rows.length > 0 ? rows : (effectiveMode === 'edit' && !pac ? [createEmptyContactRow()] : []));
    setErrorMsg(null);
    setSuccessMsg(null);
    setCopiedId(null);
  }, [isOpen, pac?.id, pac?.name, pac?.razaoSocial, pac?.cnpj, pac?.contacts, fallbackPacName, initialMode, canEdit]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isCreatingNew = !pac;
  const displayContacts = sanitizePacContacts(pac?.contacts);

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard fallback not available in restricted contexts
    }
  };

  const handleStartEdit = (addBlankContact = false) => {
    if (!canEdit) return;
    setName(pac?.name || fallbackPacName || '');
    setRazaoSocial(pac?.razaoSocial || '');
    setCnpj(pac?.cnpj ? formatCNPJMask(pac.cnpj) : '');
    const existingRows = toEditableRows(pac?.contacts);
    if (addBlankContact && existingRows.length === 0) {
      setContactRows([createEmptyContactRow()]);
    } else if (addBlankContact) {
      setContactRows([...existingRows, createEmptyContactRow()]);
    } else {
      setContactRows(existingRows);
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setMode('edit');
  };

  const handleAddRow = () => {
    setContactRows((prev) => [...prev, createEmptyContactRow()]);
  };

  const handleRemoveRow = (rowId: string) => {
    setContactRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleUpdateRow = (rowId: string, patch: Partial<EditableContactRow>) => {
    setContactRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, ...patch } : r))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || isSaving) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Informe o Nome Amigável do PAC.');
      return;
    }

    const normalizedContacts: PacContact[] = [];
    for (let i = 0; i < contactRows.length; i++) {
      const row = contactRows[i];
      const cName = row.name.trim();
      const cPhone = formatPhoneBR(row.phone);
      const cEmail = row.email.trim();
      const cRole = row.roleSelect === 'Outro' ? row.customRole.trim() : row.roleSelect;

      // Ignore completely blank rows
      if (!cName && !cPhone && !cEmail) {
        continue;
      }

      if (!cName) {
        setErrorMsg(`Informe o nome do contato #${i + 1}.`);
        return;
      }
      if (!cPhone && !cEmail) {
        setErrorMsg(`Informe pelo menos um telefone ou e-mail para o contato "${cName}".`);
        return;
      }
      if (!cRole) {
        setErrorMsg(`Informe a função personalizada do contato "${cName}".`);
        return;
      }
      if (cEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cEmail)) {
        setErrorMsg(`O e-mail informado para "${cName}" não parece válido.`);
        return;
      }

      normalizedContacts.push({
        id: row.id,
        name: cName,
        role: cRole,
        phone: cPhone,
        email: cEmail
      });
    }

    setIsSaving(true);
    try {
      await onSave({
        id: pac?.id,
        name: trimmedName,
        razaoSocial: razaoSocial.trim(),
        cnpj: formatCNPJMask(cnpj),
        contacts: normalizedContacts
      });
      setMode('view');
      setSuccessMsg(
        isCreatingNew
          ? 'Cadastro do PAC criado com sucesso.'
          : 'Dados cadastrais e contatos do PAC salvos com sucesso.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível salvar os dados do PAC.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 backdrop-blur-[1px] animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Ficha Cadastral do PAC"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#ECF6F8] text-[#0F4C5C] flex items-center justify-center shrink-0">
              <Building2 size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">
                {mode === 'edit'
                  ? isCreatingNew
                    ? 'Cadastrar Novo PAC'
                    : `Editar PAC · ${pac?.name || ''}`
                  : pac?.name || fallbackPacName || 'Dados do PAC'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {mode === 'edit'
                  ? 'Atualize identificação da empresa e contatos para atendimento.'
                  : 'Ficha cadastral e canais de contato do PAC.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mode === 'view' && canEdit && pac && (
              <button
                type="button"
                onClick={() => handleStartEdit(false)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 size={14} />
                Editar Cadastro
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
              aria-label="Fechar ficha do PAC"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        {mode === 'view' ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {successMsg && (
              <div
                role="status"
                className="px-4 py-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-medium flex items-center gap-2"
              >
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {!pac ? (
              <div className="py-10 px-4 text-center border border-dashed border-slate-300 rounded-xl space-y-3">
                <Building2 size={32} className="mx-auto text-slate-300" />
                <div className="space-y-1">
                  <h4 className="font-display font-semibold text-sm text-slate-900">
                    PAC ainda não possui ficha cadastral completa
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    O nome <strong className="text-slate-700">{fallbackPacName}</strong> consta nos lotes, mas ainda não foi cadastrado em Gerenciar PACs com Razão Social, CNPJ e contatos.
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleStartEdit(true)}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    Cadastrar Dados e Contatos Agora
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Identification Summary */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-slate-200">
                  <div className="space-y-1">
                    <span className="block text-xs text-slate-500">Razão Social</span>
                    <p className="text-sm font-medium text-slate-900 break-words">
                      {pac.razaoSocial || 'Não informada'}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="block text-xs text-slate-500">CNPJ</span>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-mono tabular-nums font-medium text-slate-900">
                        {pac.cnpj || 'Não informado'}
                      </p>
                      {pac.cnpj && (
                        <button
                          type="button"
                          onClick={() => handleCopyText('cnpj', pac.cnpj || '')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 hover:text-[#0F4C5C] hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                          title="Copiar CNPJ"
                        >
                          {copiedId === 'cnpj' ? (
                            <>
                              <Check size={12} className="text-emerald-600" />
                              <span className="text-emerald-700">Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy size={12} />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                {/* Contacts List */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display font-semibold text-sm text-slate-900 flex items-center gap-2">
                      <Users size={15} className="text-[#0F4C5C]" />
                      <span>Contatos do PAC ({displayContacts.length})</span>
                    </h4>
                    {canEdit && displayContacts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(true)}
                        className="text-xs font-semibold text-[#0F4C5C] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <UserPlus size={13} />
                        Adicionar Contato
                      </button>
                    )}
                  </div>

                  {displayContacts.length === 0 ? (
                    <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2.5">
                      <p className="text-xs text-slate-500">
                        Nenhum contato cadastrado para este PAC ainda.
                      </p>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(true)}
                          className="min-h-[38px] px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0F4C5C] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <UserPlus size={14} />
                          Adicionar Primeiro Contato
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
                      {displayContacts.map((contact) => {
                        const waHref = buildWhatsAppHref(contact.phone);
                        const telHref = buildTelHref(contact.phone);
                        const mailHref = contact.email ? `mailto:${contact.email}` : null;
                        const copyPayload = [
                          `${pac.name} — ${contact.name} (${contact.role})`,
                          contact.phone ? `Tel: ${contact.phone}` : '',
                          contact.email ? `E-mail: ${contact.email}` : ''
                        ]
                          .filter(Boolean)
                          .join(' | ');

                        return (
                          <div
                            key={contact.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-sm font-semibold text-slate-900">
                                  {contact.name}
                                </span>
                                <span aria-hidden="true" className="text-slate-300">·</span>
                                <span className="text-xs font-medium text-[#0F4C5C]">
                                  {contact.role}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                                {contact.phone && (
                                  <span className="font-mono tabular-nums">
                                    {contact.phone}
                                  </span>
                                )}
                                {contact.phone && contact.email && (
                                  <span aria-hidden="true" className="text-slate-300">/</span>
                                )}
                                {contact.email && (
                                  <span className="break-all">{contact.email}</span>
                                )}
                              </div>
                            </div>

                            {/* Quick Contact Actions */}
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {waHref && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                                  title={`Abrir WhatsApp de ${contact.name}`}
                                >
                                  <MessageCircle size={13} />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              {telHref && (
                                <a
                                  href={telHref}
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                                  title={`Ligar para ${contact.name}`}
                                >
                                  <Phone size={13} />
                                  <span>Ligar</span>
                                </a>
                              )}
                              {mailHref && (
                                <a
                                  href={mailHref}
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                                  title={`Enviar e-mail para ${contact.name}`}
                                >
                                  <Mail size={13} />
                                  <span>E-mail</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopyText(contact.id, copyPayload)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                title="Copiar dados do contato"
                              >
                                {copiedId === contact.id ? (
                                  <>
                                    <Check size={13} className="text-emerald-600" />
                                    <span className="text-emerald-700">Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={13} />
                                    <span>Copiar</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        ) : (
          /* Edit / Create Form */
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              {errorMsg && (
                <div
                  role="alert"
                  className="px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-red-900 text-xs font-medium flex items-center gap-2"
                >
                  <AlertCircle size={15} className="text-red-600 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Company Identification */}
              <section className="space-y-4">
                <h4 className="font-display font-semibold text-sm text-slate-900">
                  1. Dados Cadastrais do PAC
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label htmlFor="pac-edit-name" className="block text-xs font-medium text-slate-700">
                      Nome Amigável do PAC *
                    </label>
                    <input
                      id="pac-edit-name"
                      type="text"
                      required
                      placeholder="Ex: PAC 01 - Curitiba"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="pac-edit-razao" className="block text-xs font-medium text-slate-700">
                      Razão Social
                    </label>
                    <input
                      id="pac-edit-razao"
                      type="text"
                      placeholder="Razão Social para notificações e relatórios"
                      value={razaoSocial}
                      onChange={(e) => setRazaoSocial(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="pac-edit-cnpj" className="block text-xs font-medium text-slate-700">
                      CNPJ
                    </label>
                    <input
                      id="pac-edit-cnpj"
                      type="text"
                      placeholder="00.000.000/0000-00"
                      value={cnpj}
                      onChange={(e) => setCnpj(formatCNPJMask(e.target.value))}
                      className="w-full min-h-[40px] px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                    />
                  </div>
                </div>
              </section>

              <hr className="border-slate-200" />

              {/* Multiple Contacts Editor */}
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display font-semibold text-sm text-slate-900">
                      2. Contatos ({contactRows.length})
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Cadastre quantos contatos forem necessários com função, telefone e e-mail.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0F4C5C] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus size={14} />
                    Adicionar Contato
                  </button>
                </div>

                {contactRows.length === 0 ? (
                  <div className="py-6 px-4 text-center border border-dashed border-slate-200 rounded-xl">
                    <p className="text-xs text-slate-500">
                      Nenhum contato adicionado. Clique em <strong>Adicionar Contato</strong> acima para incluir um responsável.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/40">
                    {contactRows.map((row, idx) => (
                      <div key={row.id} className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-600">
                            Contato #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Remover este contato"
                          >
                            <Trash2 size={13} />
                            <span>Remover</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-xs font-medium text-slate-600">
                              Nome *
                            </label>
                            <input
                              type="text"
                              placeholder="Ex: Maria Oliveira"
                              value={row.name}
                              onChange={(e) => handleUpdateRow(row.id, { name: e.target.value })}
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs font-medium text-slate-600">
                              Função *
                            </label>
                            <select
                              value={row.roleSelect}
                              onChange={(e) =>
                                handleUpdateRow(row.id, {
                                  roleSelect: e.target.value,
                                  customRole: e.target.value === 'Outro' ? row.customRole : ''
                                })
                              }
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20 cursor-pointer"
                            >
                              {PAC_CONTACT_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                              <option value="Outro">Outro (especificar)</option>
                            </select>
                            {row.roleSelect === 'Outro' && (
                              <input
                                type="text"
                                placeholder="Informe a função..."
                                value={row.customRole}
                                onChange={(e) => handleUpdateRow(row.id, { customRole: e.target.value })}
                                className="w-full mt-1.5 min-h-[36px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                              />
                            )}
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs font-medium text-slate-600">
                              Telefone / WhatsApp
                            </label>
                            <input
                              type="tel"
                              placeholder="(41) 99999-9999"
                              value={row.phone}
                              onChange={(e) => handleUpdateRow(row.id, { phone: formatPhoneBR(e.target.value) })}
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs font-medium text-slate-600">
                              E-mail
                            </label>
                            <input
                              type="email"
                              placeholder="contato@empresa.com.br"
                              value={row.email}
                              onChange={(e) => handleUpdateRow(row.id, { email: e.target.value })}
                              className="w-full min-h-[38px] px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/20"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Edit Mode Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (initialMode === 'view' && pac) {
                    setMode('view');
                    setErrorMsg(null);
                  } else {
                    onClose();
                  }
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {isCreatingNew ? 'Cadastrar PAC' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        )}

        {/* View Mode Footer */}
        {mode === 'view' && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
            <span className="text-xs text-slate-500">
              {canEdit
                ? 'Você pode editar dados e contatos do PAC. Exclusão é restrita ao Administrador.'
                : 'Modo visualização · Utilize os atalhos acima para contatar o PAC.'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
