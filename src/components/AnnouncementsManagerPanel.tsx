import React, { useMemo, useRef, useState } from 'react';
import {
  Megaphone,
  Upload,
  Calendar,
  Eye,
  Edit3,
  Trash2,
  Pause,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Link2,
  Image as ImageIcon,
  X,
  Loader2
} from 'lucide-react';
import {
  AnnouncementBanner,
  AnnouncementLifecycleStatus,
  addDaysToIsoDate,
  compressBannerImageFile,
  formatIsoDateBr,
  getAnnouncementStatus,
  getLocalTodayIso,
  isValidBannerImageSrc
} from '../types/announcements';

interface AnnouncementsManagerPanelProps {
  announcements: AnnouncementBanner[];
  onSaveAnnouncement: (
    payload: {
      id?: string;
      title: string;
      imageUrl: string;
      startDate: string;
      endDate: string;
      active: boolean;
    }
  ) => Promise<void>;
  onToggleActive: (banner: AnnouncementBanner) => Promise<void>;
  onDeleteAnnouncement: (bannerId: string) => Promise<void>;
  onPreviewBanner: (banner: AnnouncementBanner) => void;
  onResetDismissedInBrowser: () => void;
  dismissedCount: number;
}

const STATUS_META: Record<
  AnnouncementLifecycleStatus,
  { label: string; textClass: string; icon: React.ReactNode }
> = {
  ACTIVE: {
    label: 'Em exibição',
    textClass: 'text-emerald-700',
    icon: <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
  },
  SCHEDULED: {
    label: 'Agendado',
    textClass: 'text-[#0F4C5C]',
    icon: <Clock size={14} className="text-[#0F4C5C] shrink-0" />
  },
  PAUSED: {
    label: 'Pausado',
    textClass: 'text-amber-700',
    icon: <Pause size={14} className="text-amber-600 shrink-0" />
  },
  EXPIRED: {
    label: 'Encerrado',
    textClass: 'text-slate-500',
    icon: <Calendar size={14} className="text-slate-400 shrink-0" />
  }
};

export default function AnnouncementsManagerPanel({
  announcements,
  onSaveAnnouncement,
  onToggleActive,
  onDeleteAnnouncement,
  onPreviewBanner,
  onResetDismissedInBrowser,
  dismissedCount
}: AnnouncementsManagerPanelProps) {
  const todayIso = getLocalTodayIso();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageSourceMode, setImageSourceMode] = useState<'upload' | 'url'>('upload');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(addDaysToIsoDate(todayIso, 7));
  const [active, setActive] = useState(true);

  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SCHEDULED' | 'OTHER'>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetForm = () => {
    const today = getLocalTodayIso();
    setEditingId(null);
    setTitle('');
    setImageUrl('');
    setImageSourceMode('upload');
    setStartDate(today);
    setEndDate(addDaysToIsoDate(today, 7));
    setActive(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleStartEdit = (banner: AnnouncementBanner) => {
    setEditingId(banner.id);
    setTitle(banner.title);
    setImageUrl(banner.imageUrl);
    setImageSourceMode(banner.imageUrl.startsWith('http') ? 'url' : 'upload');
    setStartDate(banner.startDate);
    setEndDate(banner.endDate);
    setActive(banner.active);
    setFeedback(null);
    setConfirmDeleteId(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', message: 'Selecione um arquivo de imagem válido (JPG, PNG ou WebP).' });
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'A imagem selecionada excede 12 MB. Escolha um arquivo menor.' });
      return;
    }

    setIsProcessingImage(true);
    setFeedback(null);
    try {
      const optimized = await compressBannerImageFile(file);
      setImageUrl(optimized);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível otimizar a imagem selecionada.'
      });
    } finally {
      setIsProcessingImage(false);
    }
  };

  const applyDurationPreset = (days: number) => {
    const base = startDate || getLocalTodayIso();
    setStartDate(base);
    setEndDate(addDaysToIsoDate(base, days));
  };

  const validateForm = (): string | null => {
    if (!title.trim()) return 'Informe um título para identificar o aviso.';
    if (!imageUrl.trim()) return 'Envie uma imagem ou informe o endereço da arte do banner.';
    if (!isValidBannerImageSrc(imageUrl)) {
      return 'O endereço da imagem precisa ser um arquivo enviado, caminho interno ou link http/https válido.';
    }
    if (!startDate || !endDate) return 'Informe a data de postagem e a data de retirada.';
    if (endDate < startDate) {
      return 'A data de retirada precisa ser igual ou posterior à data de postagem.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setFeedback({ type: 'error', message: validationError });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      await onSaveAnnouncement({
        id: editingId || undefined,
        title: title.trim(),
        imageUrl: imageUrl.trim(),
        startDate,
        endDate,
        active
      });
      setFeedback({
        type: 'success',
        message: editingId
          ? 'Aviso atualizado e salvo com sucesso.'
          : 'Novo aviso cadastrado e agendado com sucesso.'
      });
      resetForm();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível salvar o aviso agora.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePreviewDraft = () => {
    const validationError = validateForm();
    if (validationError) {
      setFeedback({ type: 'error', message: validationError });
      return;
    }
    onPreviewBanner({
      id: editingId || 'preview_draft',
      title: title.trim(),
      imageUrl: imageUrl.trim(),
      startDate,
      endDate,
      active
    });
  };

  const filteredAnnouncements = useMemo(() => {
    return announcements.filter((item) => {
      const status = getAnnouncementStatus(item, todayIso);
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'ACTIVE') return status === 'ACTIVE';
      if (statusFilter === 'SCHEDULED') return status === 'SCHEDULED';
      return status === 'PAUSED' || status === 'EXPIRED';
    });
  }, [announcements, statusFilter, todayIso]);

  const counts = useMemo(() => {
    let activeCount = 0;
    let scheduledCount = 0;
    let otherCount = 0;
    announcements.forEach((item) => {
      const st = getAnnouncementStatus(item, todayIso);
      if (st === 'ACTIVE') activeCount += 1;
      else if (st === 'SCHEDULED') scheduledCount += 1;
      else otherCount += 1;
    });
    return { activeCount, scheduledCount, otherCount };
  }, [announcements, todayIso]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-slate-900">
      {/* Cabeçalho da Ferramenta */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1">
          <h4 className="font-display font-bold tracking-tight text-lg text-slate-900 flex items-center gap-2">
            <Megaphone size={20} className="text-[#0F4C5C] shrink-0" />
            <span>Avisos e Banners em Popup</span>
          </h4>
          <p className="text-sm text-slate-600 max-w-3xl">
            Publique comunicados visuais exibidos sobre o aplicativo durante o período definido. Os usuários podem clicar na imagem para esconder ou marcar a opção de não mostrar novamente.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onResetDismissedInBrowser();
            setFeedback({
              type: 'success',
              message: 'Os avisos ocultados neste navegador foram reativados para exibição.'
            });
          }}
          className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto cursor-pointer"
          title="Limpa os avisos silenciados neste navegador para testar novamente o popup"
        >
          <RotateCcw size={14} className="text-slate-500" />
          <span>
            Reexibir ocultados neste navegador
            {dismissedCount > 0 ? ` (${dismissedCount})` : ''}
          </span>
        </button>
      </div>

      {/* Feedback de sucesso / erro */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle size={16} className="text-red-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current/70 hover:text-current cursor-pointer"
            aria-label="Fechar mensagem"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Grid principal: Formulário à esquerda, Lista agendada à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Formulário de Criação / Edição */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h5 className="font-display font-bold text-sm text-slate-900">
              {editingId ? 'Editar Aviso Programado' : 'Novo Aviso em Popup'}
            </h5>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setFeedback(null);
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Cancelar edição
              </button>
            )}
          </div>

          {/* Título */}
          <div className="space-y-1.5">
            <label htmlFor="banner-title-input" className="block text-xs font-semibold text-slate-700">
              Título do aviso
            </label>
            <input
              id="banner-title-input"
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Homenagem ao Roberto, Recesso de Fim de Ano..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
            />
          </div>

          {/* Origem da Imagem */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Imagem do banner</span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setImageSourceMode('upload')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                    imageSourceMode === 'upload'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Upload size={12} />
                  <span>Arquivo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImageSourceMode('url')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ${
                    imageSourceMode === 'url'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Link2 size={12} />
                  <span>Link</span>
                </button>
              </div>
            </div>

            {imageSourceMode === 'upload' ? (
              <div className="relative border border-dashed border-slate-300 hover:border-[#0F4C5C] rounded-xl p-4 bg-slate-50/70 transition-colors text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  disabled={isProcessingImage}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-wait"
                />
                {isProcessingImage ? (
                  <div className="py-5 flex flex-col items-center justify-center gap-2 text-slate-600">
                    <Loader2 size={22} className="animate-spin text-[#0F4C5C]" />
                    <span className="text-xs font-medium">Otimizando imagem para publicação...</span>
                  </div>
                ) : imageUrl ? (
                  <div className="space-y-2.5">
                    <img
                      src={imageUrl}
                      alt={title || 'Prévia do banner'}
                      referrerPolicy="no-referrer"
                      className="max-h-48 w-auto mx-auto rounded-lg border border-slate-200 object-contain bg-white"
                    />
                    <p className="text-[11px] text-slate-500">
                      Clique aqui para trocar a imagem
                    </p>
                  </div>
                ) : (
                  <div className="py-5 flex flex-col items-center justify-center gap-1.5 text-slate-600">
                    <ImageIcon size={24} className="text-slate-400" />
                    <span className="text-xs font-semibold text-slate-700">
                      Clique ou arraste a arte do aviso
                    </span>
                    <span className="text-[11px] text-slate-500">
                      JPG, PNG ou WebP (otimização automática)
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... ou /assets/..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                />
                {imageUrl && isValidBannerImageSrc(imageUrl) && (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg">
                    <img
                      src={imageUrl}
                      alt={title || 'Prévia do banner'}
                      referrerPolicy="no-referrer"
                      className="max-h-40 w-auto mx-auto rounded object-contain"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Datas de Postagem e Retirada */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="banner-start-date" className="block text-xs font-semibold text-slate-700">
                  Data de postagem
                </label>
                <input
                  id="banner-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartDate(nextStart);
                    if (endDate && nextStart && endDate < nextStart) {
                      setEndDate(nextStart);
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="banner-end-date" className="block text-xs font-semibold text-slate-700">
                  Data de retirada
                </label>
                <input
                  id="banner-end-date"
                  type="date"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F4C5C]/25 focus:border-[#0F4C5C]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 mr-1">Duração rápida:</span>
              {[3, 7, 15, 30].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => applyDurationPreset(days)}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  +{days} dias
                </button>
              ))}
            </div>
          </div>

          {/* Ativo / Pausado */}
          <label className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
            <div>
              <span className="block text-xs font-semibold text-slate-800">
                Aviso ativo para exibição
              </span>
              <span className="block text-[11px] text-slate-500">
                Quando desativado, o banner fica pausado mesmo dentro do período agendado.
              </span>
            </div>
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#0F4C5C] focus:ring-[#0F4C5C] cursor-pointer shrink-0"
            />
          </label>

          {/* Botões de ação */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handlePreviewDraft}
              disabled={!imageUrl}
              className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Eye size={14} />
              <span>Pré-visualizar</span>
            </button>
            <button
              type="submit"
              disabled={isSaving || isProcessingImage}
              className="px-4 py-2 bg-[#0F4C5C] hover:bg-[#0B3B48] text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {isSaving && <Loader2 size={14} className="animate-spin" />}
              <span>{editingId ? 'Salvar Alterações' : 'Publicar Aviso'}</span>
            </button>
          </div>
        </form>

        {/* Lista de Avisos Cadastrados */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h5 className="font-display font-bold text-sm text-slate-900">
                Avisos cadastrados ({announcements.length})
              </h5>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {counts.activeCount} em exibição · {counts.scheduledCount} agendados · {counts.otherCount} pausados ou encerrados
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
              {(
                [
                  { key: 'ALL', label: 'Todos' },
                  { key: 'ACTIVE', label: 'Em exibição' },
                  { key: 'SCHEDULED', label: 'Agendados' },
                  { key: 'OTHER', label: 'Outros' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAnnouncements.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Megaphone size={28} className="mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">
                Nenhum aviso encontrado neste filtro
              </p>
              <p className="text-xs text-slate-500">
                Use o formulário ao lado para publicar ou agendar um novo comunicado em popup.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredAnnouncements.map((item) => {
                const lifecycle = getAnnouncementStatus(item, todayIso);
                const meta = STATUS_META[lifecycle];
                const isBusy = busyId === item.id;
                const isEditingThis = editingId === item.id;

                return (
                  <div
                    key={item.id}
                    className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                      isEditingThis ? 'bg-teal-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => onPreviewBanner(item)}
                        title="Clique para pré-visualizar o popup"
                        className="w-14 h-18 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h6 className="text-sm font-semibold text-slate-900 truncate">
                            {item.title}
                          </h6>
                          <span className={`inline-flex items-center gap-1 text-xs font-medium ${meta.textClass}`}>
                            {meta.icon}
                            <span>{meta.label}</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 tabular-nums">
                          <span>Postagem: {formatIsoDateBr(item.startDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span>Retirada: {formatIsoDateBr(item.endDate)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              try {
                                await onDeleteAnnouncement(item.id);
                                if (editingId === item.id) resetForm();
                                setConfirmDeleteId(null);
                                setFeedback({ type: 'success', message: 'Aviso removido com sucesso.' });
                              } catch (err: any) {
                                setFeedback({
                                  type: 'error',
                                  message: err?.message || 'Erro ao remover o aviso.'
                                });
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            Confirmar exclusão
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onPreviewBanner(item)}
                            title="Pré-visualizar popup"
                            className="p-2 text-slate-600 hover:text-[#0F4C5C] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(item)}
                            title="Editar aviso e datas"
                            className="p-2 text-slate-600 hover:text-[#0F4C5C] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit3 size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(item.id);
                              setFeedback(null);
                              try {
                                await onToggleActive(item);
                                setFeedback({
                                  type: 'success',
                                  message: item.active
                                    ? 'Aviso pausado com sucesso.'
                                    : 'Aviso reativado com sucesso.'
                                });
                              } catch (err: any) {
                                setFeedback({
                                  type: 'error',
                                  message: err?.message || 'Erro ao alterar o status do aviso.'
                                });
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            title={item.active ? 'Pausar exibição' : 'Ativar exibição'}
                            className="p-2 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {item.active ? <Pause size={16} /> : <Play size={16} />}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(item.id)}
                            title="Excluir aviso"
                            className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
