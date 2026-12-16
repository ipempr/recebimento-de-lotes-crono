import React, { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ImageOff, Eye } from 'lucide-react';
import { AnnouncementBanner, formatIsoDateBr } from '../types/announcements';

interface AnnouncementPopupModalProps {
  banners: AnnouncementBanner[];
  previewMode?: boolean;
  onDismissSession: (bannerId: string) => void;
  onDismissPermanently: (bannerId: string) => void;
  onCloseAll?: () => void;
}

export default function AnnouncementPopupModal({
  banners,
  previewMode = false,
  onDismissSession,
  onDismissPermanently,
  onCloseAll
}: AnnouncementPopupModalProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (currentIndex >= banners.length && banners.length > 0) {
      setCurrentIndex(0);
    }
  }, [banners.length, currentIndex]);

  useEffect(() => {
    setDontShowAgain(false);
  }, [currentIndex, banners]);

  const currentBanner = banners[currentIndex];

  const handleHideCurrent = () => {
    if (!currentBanner) return;
    if (previewMode) {
      onCloseAll?.();
      return;
    }
    if (dontShowAgain) {
      onDismissPermanently(currentBanner.id);
    } else {
      onDismissSession(currentBanner.id);
    }
  };

  useEffect(() => {
    if (!currentBanner) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleHideCurrent();
      } else if (e.key === 'ArrowRight' && banners.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % banners.length);
      } else if (e.key === 'ArrowLeft' && banners.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + banners.length) % banners.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentBanner, dontShowAgain, previewMode, banners.length]);

  if (!currentBanner) return null;

  const hasImageError = Boolean(failedImages[currentBanner.id]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={currentBanner.title || 'Aviso do sistema'}
      onClick={handleHideCurrent}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6 animate-in fade-in duration-200 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col items-center max-w-[min(94vw,680px)] max-h-[94dvh] bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden cursor-default animate-in zoom-in-95 duration-200"
      >
        {/* Botão X flutuante de fechamento rápido */}
        <button
          type="button"
          onClick={handleHideCurrent}
          aria-label="Fechar aviso"
          title="Fechar aviso (Esc)"
          className="absolute top-3 right-3 z-20 w-10 h-10 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <X size={20} />
        </button>

        {/* Banner clicável para esconder */}
        <button
          type="button"
          onClick={handleHideCurrent}
          title="Clique na imagem para fechar o aviso"
          className="group relative w-full bg-slate-900/5 flex items-center justify-center overflow-hidden cursor-pointer focus-visible:outline-none"
        >
          {!hasImageError ? (
            <img
              src={currentBanner.imageUrl}
              alt={currentBanner.title || 'Comunicado'}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [currentBanner.id]: true }))
              }
              className="block max-h-[76dvh] w-auto max-w-full object-contain select-none transition-opacity duration-200 group-hover:opacity-95"
            />
          ) : (
            <div className="w-full min-w-[320px] sm:min-w-[440px] py-16 px-8 flex flex-col items-center justify-center text-center bg-slate-50 text-slate-600 gap-3">
              <div className="w-12 h-12 rounded-xl bg-slate-200/80 text-slate-500 flex items-center justify-center">
                <ImageOff size={24} />
              </div>
              <div className="space-y-1">
                <p className="text-base font-display font-semibold text-slate-900">
                  {currentBanner.title}
                </p>
                <p className="text-xs text-slate-500">
                  Não foi possível carregar a imagem deste aviso. Clique para fechar.
                </p>
              </div>
            </div>
          )}
        </button>

        {/* Barra de controles limpa abaixo do banner */}
        <div className="w-full px-4 sm:px-5 py-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {previewMode ? (
              <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                <Eye size={15} className="text-[#0F4C5C] shrink-0" />
                <span className="truncate font-medium text-slate-800">
                  Pré-visualização
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-500 tabular-nums whitespace-nowrap">
                  {formatIsoDateBr(currentBanner.startDate)} a {formatIsoDateBr(currentBanner.endDate)}
                </span>
              </div>
            ) : (
              <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 hover:text-slate-900 cursor-pointer select-none min-h-[36px]">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#0F4C5C] focus:ring-[#0F4C5C] cursor-pointer"
                />
                <span>Não mostrar novamente</span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            {banners.length > 1 && (
              <div className="flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIndex((prev) => (prev - 1 + banners.length) % banners.length)
                  }
                  aria-label="Aviso anterior"
                  className="w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500 px-1.5 whitespace-nowrap">
                  {currentIndex + 1} / {banners.length}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentIndex((prev) => (prev + 1) % banners.length)}
                  aria-label="Próximo aviso"
                  className="w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleHideCurrent}
              className="px-4 py-2 bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
            >
              {previewMode ? 'Fechar prévia' : 'Fechar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
