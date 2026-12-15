import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  X,
  ArrowRight,
  ArrowLeft,
  Lock,
  LayoutDashboard,
  Building2,
  Bell,
  BarChart3,
  Settings2,
  Users,
  Database,
  Check,
  Minus,
  Info,
  Camera,
  FileText,
  Download
} from 'lucide-react';
import {
  TUTORIAL_MODULES,
  ROLE_LABELS,
  normalizeSearchText,
  type TutorialModule,
  type TutorialTopic,
  type TutorialRole,
  type TutorialRoleFilter,
  type AppNavTab
} from '../data/tutorialContent';
import {
  DEFAULT_PRODUCTIVITY_WEIGHTS,
  formatWeightPercent,
  sanitizeProductivityWeights,
  type ProductivityWeightsConfig
} from '../types/productivityWeights';
import { type NotificationRulesConfig } from '../types/notificationRules';
import { ExecutivePresentationModal } from './ExecutivePresentationModal';
import { generateExecutivePresentationPdf } from '../utils/executivePresentationPdf';

interface SystemTutorialProps {
  currentUserRole?: TutorialRole;
  isUserAdmin?: boolean;
  canEditData?: boolean;
  onNavigateTab?: (tab: AppNavTab) => void;
  productivityWeights?: ProductivityWeightsConfig;
  notificationRules?: NotificationRulesConfig;
  logoUrl?: string;
}

const MODULE_ICONS: Record<TutorialModule['id'], React.FC<{ size?: number; className?: string }>> = {
  dashboard: LayoutDashboard,
  reading: Camera,
  pacs: Building2,
  notifications: Bell,
  stats: BarChart3,
  config: Settings2,
  users: Users,
  storage: Database
};

const QUICK_SEARCH_SUGGESTIONS = ['WhatsApp', 'Perdão', '17 dias', 'Relatório Excel', 'Excluir PAC', 'Permissões'];

const ROLE_FILTER_OPTIONS: { id: TutorialRoleFilter; label: string }[] = [
  { id: 'all', label: 'Todos os perfis' },
  { id: 'ADMIN', label: 'Administrador' },
  { id: 'OPERADOR', label: 'Operador' },
  { id: 'VISUALIZADOR', label: 'Visualizador' }
];

function formatRolesLine(roles: TutorialRole[]): string {
  if (roles.length === 3) return 'Todos os perfis';
  return roles.map((r) => ROLE_LABELS[r]).join(' · ');
}

function topicMatchesQuery(module: TutorialModule, topic: TutorialTopic, normalizedQuery: string): boolean {
  const haystack = normalizeSearchText(
    [
      module.title,
      module.subtitle,
      ...module.keywords,
      topic.title,
      topic.summary,
      topic.note || '',
      ...topic.keywords,
      ...(topic.steps || []).flatMap((s) => [s.title, s.description]),
      ...(topic.rules || []).flatMap((r) => [r.label, r.value, r.detail]),
      ...(topic.permissions || []).flatMap((p) => [p.capability, p.admin, p.operator, p.viewer])
    ].join(' ')
  );

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  return tokens.every((token) => haystack.includes(token));
}

export function SystemTutorial({
  currentUserRole = 'ADMIN',
  isUserAdmin = true,
  canEditData = true,
  onNavigateTab,
  productivityWeights = DEFAULT_PRODUCTIVITY_WEIGHTS,
  notificationRules,
  logoUrl
}: SystemTutorialProps) {
  const [activeModuleId, setActiveModuleId] = useState<TutorialModule['id']>('dashboard');
  const [roleFilter, setRoleFilter] = useState<TutorialRoleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedTopicId, setHighlightedTopicId] = useState<string | null>(null);
  const [isExecutiveModalOpen, setIsExecutiveModalOpen] = useState(false);
  const [pdfDownloaded, setPdfDownloaded] = useState(false);
  const contentTopRef = useRef<HTMLDivElement | null>(null);

  const handleQuickDownloadExecutivePdf = () => {
    generateExecutivePresentationPdf({
      logoUrl,
      productivityWeights,
      notificationRules
    });
    setPdfDownloaded(true);
    window.setTimeout(() => setPdfDownloaded(false), 2800);
  };

  const activeWeights = useMemo(
    () => sanitizeProductivityWeights(productivityWeights),
    [productivityWeights]
  );

  // Hydrate dynamic productivity weights into the Stats tutorial module, then filter by role
  const visibleModules = useMemo(() => {
    const rLabel = formatWeightPercent(activeWeights.recebido);
    const lLabel = formatWeightPercent(activeWeights.lido);
    const iLabel = formatWeightPercent(activeWeights.informado);

    return TUTORIAL_MODULES.map((mod) => {
      const hydratedTopics = mod.topics.map((topic) => {
        if (topic.id !== 'stats-equipe' || !topic.rules) return topic;
        return {
          ...topic,
          note: 'Administradores podem calibrar esses percentuais (mantendo soma exata de 100%) em Configurações > Pesos de Produtividade ou pelo atalho Ajustar Pesos na tela de Estatísticas.',
          rules: topic.rules.map((rule) => {
            if (rule.label === 'Etapa Recebido') return { ...rule, value: `Peso ${rLabel}` };
            if (rule.label === 'Etapa Lido') return { ...rule, value: `Peso ${lLabel}` };
            if (rule.label === 'Etapa Informado / Conferido') return { ...rule, value: `Peso ${iLabel}` };
            return rule;
          })
        };
      });

      const filteredTopics =
        roleFilter === 'all'
          ? hydratedTopics
          : hydratedTopics.filter((topic) => topic.roles.includes(roleFilter));
      return {
        ...mod,
        keywords: mod.id === 'stats'
          ? Array.from(new Set([...mod.keywords, rLabel, lLabel, iLabel, 'pesos de produtividade']))
          : mod.keywords,
        topics: filteredTopics
      };
    }).filter((mod) => {
      if (roleFilter === 'all') return true;
      return mod.roles.includes(roleFilter) && mod.topics.length > 0;
    });
  }, [roleFilter, activeWeights]);

  // Keep activeModuleId valid whenever roleFilter narrows the list
  useEffect(() => {
    if (visibleModules.length > 0 && !visibleModules.some((m) => m.id === activeModuleId)) {
      setActiveModuleId(visibleModules[0].id);
    }
  }, [visibleModules, activeModuleId]);

  const activeModuleIndex = useMemo(
    () => visibleModules.findIndex((m) => m.id === activeModuleId),
    [visibleModules, activeModuleId]
  );

  const activeModule = visibleModules[activeModuleIndex] || visibleModules[0] || null;
  const previousModule = activeModuleIndex > 0 ? visibleModules[activeModuleIndex - 1] : null;
  const nextModule =
    activeModuleIndex >= 0 && activeModuleIndex < visibleModules.length - 1
      ? visibleModules[activeModuleIndex + 1]
      : null;

  // Instant search results across all role-filtered modules
  const normalizedQuery = useMemo(() => normalizeSearchText(searchQuery), [searchQuery]);
  const isSearching = normalizedQuery.length > 0;

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const results: { module: TutorialModule; topic: TutorialTopic }[] = [];
    visibleModules.forEach((mod) => {
      mod.topics.forEach((topic) => {
        if (topicMatchesQuery(mod, topic, normalizedQuery)) {
          results.push({ module: mod, topic });
        }
      });
    });
    return results;
  }, [isSearching, normalizedQuery, visibleModules]);

  const canAccessShortcut = (module: TutorialModule): boolean => {
    if (!module.shortcut || !onNavigateTab) return false;
    if (module.shortcut.targetTab === 'users') return isUserAdmin;
    if (module.shortcut.targetTab === 'config') return isUserAdmin || canEditData;
    return module.shortcut.allowedRoles.includes(currentUserRole);
  };

  const getShortcutLabel = (module: TutorialModule): string => {
    if (!module.shortcut) return '';
    if (module.shortcut.targetTab === 'config' && !isUserAdmin && canEditData) {
      return 'Abrir Gerenciar PACs';
    }
    return module.shortcut.label;
  };

  const handleSelectModule = (moduleId: TutorialModule['id'], topicId?: string) => {
    setSearchQuery('');
    setActiveModuleId(moduleId);
    setHighlightedTopicId(topicId || null);

    requestAnimationFrame(() => {
      if (topicId) {
        const el = document.getElementById(`tutorial-topic-${topicId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      contentTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    if (!highlightedTopicId) return;
    const timer = window.setTimeout(() => setHighlightedTopicId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightedTopicId]);

  const renderPermissionCell = (value: string) => {
    const normalized = normalizeSearchText(value);
    const isDenied = normalized === 'nao' || normalized === 'bloqueado';
    const isAllowed = normalized.startsWith('sim') || normalized.startsWith('permitido');

    return (
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
          isDenied ? 'text-slate-400' : isAllowed ? 'text-slate-800' : 'text-slate-600'
        }`}
      >
        {isDenied ? (
          <Minus size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <Check size={13} className="text-[#0F4C5C] shrink-0" aria-hidden="true" />
        )}
        <span>{value}</span>
      </span>
    );
  };

  const renderShortcutControl = (module: TutorialModule) => {
    if (!module.shortcut) return null;

    if (canAccessShortcut(module) && onNavigateTab) {
      return (
        <button
          type="button"
          onClick={() => onNavigateTab(module.shortcut!.targetTab)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs sm:text-sm font-medium hover:bg-[#0B3B48] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
        >
          <span>{getShortcutLabel(module)}</span>
          <ArrowRight size={15} className="shrink-0" />
        </button>
      );
    }

    if (module.shortcut.restrictedLabel) {
      return (
        <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 max-w-xs">
          <Lock size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
          <span>{module.shortcut.restrictedLabel}</span>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      ref={contentTopRef}
      className="bg-white rounded-xl border border-slate-200 overflow-hidden"
    >
      {/* Editorial Header + Search & Role Controls */}
      <header className="px-5 py-6 sm:px-8 sm:py-7 border-b border-slate-200 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-slate-500">
              Suporte e Documentação <span aria-hidden="true">·</span> IPEM-PR <span aria-hidden="true">·</span> Seu perfil atual:{' '}
              <span className="text-[#0F4C5C] font-semibold">{ROLE_LABELS[currentUserRole]}</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900">
              Manual e Tutorial do Sistema
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Consulte passo a passo como operar lotes, acessar contatos de PACs, configurar regras de notificação e gerar relatórios oficiais.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-end shrink-0">
            <button
              type="button"
              onClick={() => setIsExecutiveModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/30"
            >
              <FileText size={15} className="text-[#0F4C5C] shrink-0" />
              <span>Prévia Executiva</span>
            </button>

            <button
              type="button"
              onClick={handleQuickDownloadExecutivePdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F4C5C] hover:bg-[#0B3B48] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/40"
            >
              {pdfDownloaded ? (
                <>
                  <Check size={15} className="shrink-0" />
                  <span>PDF baixado</span>
                </>
              ) : (
                <>
                  <Download size={15} className="shrink-0" />
                  <span>PDF para Diretoria</span>
                </>
              )}
            </button>

            {roleFilter !== currentUserRole && (
              <button
                type="button"
                onClick={() => setRoleFilter(currentUserRole)}
                className="text-xs font-medium text-[#0F4C5C] hover:text-[#0B3B48] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-1"
              >
                Filtrar para meu perfil ({ROLE_LABELS[currentUserRole]})
              </button>
            )}
          </div>
        </div>

        {/* Search + Segmented Role Filter */}
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center gap-3">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar dúvida, regra ou funcionalidade (ex.: WhatsApp, perdão, 17 dias, Excel)..."
              aria-label="Buscar no tutorial"
              className="w-full min-h-[42px] pl-10 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0F4C5C] focus:ring-2 focus:ring-[#0F4C5C]/15 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Interactive Segmented Control for Role Filtering */}
          <div
            role="tablist"
            aria-label="Filtrar tutorial por perfil de acesso"
            className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          >
            {ROLE_FILTER_OPTIONS.map((opt) => {
              const isActive = roleFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setRoleFilter(opt.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/30 ${
                    isActive
                      ? 'bg-white text-[#0F4C5C] font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main 2-Column Editorial Workspace */}
      <div className="flex flex-col lg:flex-row min-h-[620px]">
        {/* Module Index Sidebar (Horizontal strip on mobile, vertical sidebar on desktop) */}
        <aside
          aria-label="Índice de módulos do tutorial"
          className="w-full lg:w-72 bg-slate-50/70 border-b lg:border-b-0 lg:border-r border-slate-200 p-3.5 sm:p-5 shrink-0"
        >
          <p className="hidden lg:block px-3 mb-2.5 text-xs font-medium text-slate-500">
            Módulos ({visibleModules.length})
          </p>

          <nav className="flex lg:flex-col flex-nowrap overflow-x-auto no-scrollbar gap-1.5 lg:gap-1">
            {visibleModules.map((mod) => {
              const Icon = MODULE_ICONS[mod.id];
              const isSelected = !isSearching && activeModule?.id === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => handleSelectModule(mod.id)}
                  aria-current={isSelected ? 'page' : undefined}
                  className={`min-h-[44px] lg:min-h-[40px] lg:w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C5C]/30 ${
                    isSelected
                      ? 'bg-[#ECF6F8] text-[#0F4C5C] font-semibold'
                      : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      size={16}
                      className={`shrink-0 ${isSelected ? 'text-[#0F4C5C]' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="font-mono tabular-nums text-[11px] opacity-65 shrink-0">
                      {mod.index}.
                    </span>
                    <span className="truncate">{mod.shortTitle}</span>
                  </span>
                  <span className="hidden lg:inline font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                    {mod.topics.length}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Editorial Quick Summary Note on Desktop */}
          <div className="hidden lg:block mt-8 pt-5 border-t border-slate-200 px-3 space-y-2">
            <p className="text-xs font-semibold text-slate-800">Dica de navegação</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Use a busca acima para localizar regras específicas como prazos, perdão automático ou contatos de PACs, e clique nos botões de atalho para abrir diretamente a tela correspondente.
            </p>
          </div>
        </aside>

        {/* Content / Search Results Viewport */}
        <div className="flex-1 min-w-0 p-5 sm:p-8 lg:p-10">
          {isSearching ? (
            /* SEARCH RESULTS MODE */
            <div className="max-w-3xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900">
                    Resultados da busca
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    <span className="font-mono tabular-nums font-semibold text-slate-800">
                      {searchResults.length}
                    </span>{' '}
                    {searchResults.length === 1 ? 'tópico encontrado' : 'tópicos encontrados'} para “{searchQuery.trim()}”
                    {roleFilter !== 'all' && ` no perfil ${ROLE_LABELS[roleFilter]}`}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs font-medium text-[#0F4C5C] hover:underline underline-offset-4 cursor-pointer"
                >
                  Voltar ao módulo atual
                </button>
              </div>

              {searchResults.length === 0 ? (
                <div className="py-10 space-y-4">
                  <p className="text-base font-display font-semibold text-slate-900">
                    Nenhum tópico encontrado para “{searchQuery.trim()}”.
                  </p>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Verifique a grafia, mude o filtro de perfil para <strong>Todos os perfis</strong> ou experimente um dos termos abaixo:
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {QUICK_SEARCH_SUGGESTIONS.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setSearchQuery(term)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:border-[#0F4C5C]/40 hover:text-[#0F4C5C] transition-colors cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3B48] transition-colors cursor-pointer"
                    >
                      Limpar busca
                    </button>
                    {roleFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setRoleFilter('all')}
                        className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Exibir todos os perfis
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {searchResults.map(({ module, topic }) => (
                    <article key={`${module.id}-${topic.id}`} className="py-5 first:pt-0 space-y-2.5">
                      <p className="text-xs text-slate-500">
                        <span className="font-mono tabular-nums font-medium text-[#0F4C5C]">
                          {module.index}.
                        </span>{' '}
                        {module.title} <span aria-hidden="true">·</span> {formatRolesLine(topic.roles)}
                      </p>
                      <h3 className="text-base font-display font-semibold text-slate-900">
                        {topic.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {topic.summary}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={() => handleSelectModule(module.id, topic.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C5C] hover:text-[#0B3B48] hover:underline underline-offset-4 cursor-pointer"
                        >
                          <span>Ler instruções completas</span>
                          <ArrowRight size={13} />
                        </button>
                        {canAccessShortcut(module) && onNavigateTab && module.shortcut && (
                          <button
                            type="button"
                            onClick={() => onNavigateTab(module.shortcut!.targetTab)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 cursor-pointer"
                          >
                            <span>{getShortcutLabel(module)}</span>
                            <ArrowRight size={13} />
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : activeModule ? (
            /* MODULE READING MODE */
            <div className="max-w-3xl">
              {/* Module Title & Direct Shortcut */}
              <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <p className="text-xs text-slate-500">
                    Módulo <span className="font-mono tabular-nums font-semibold text-[#0F4C5C]">{activeModule.index}</span>{' '}
                    <span aria-hidden="true">·</span> {formatRolesLine(activeModule.roles)}
                  </p>
                  <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900">
                    {activeModule.title}
                  </h2>
                  <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                    {activeModule.subtitle}
                  </p>
                </div>

                <div className="shrink-0 pt-1">
                  {renderShortcutControl(activeModule)}
                </div>
              </div>

              {/* Topics List separated cleanly by hairline dividers (no nested cards) */}
              <div className="divide-y divide-slate-200">
                {activeModule.topics.map((topic) => {
                  const isHighlighted = highlightedTopicId === topic.id;
                  return (
                    <section
                      key={topic.id}
                      id={`tutorial-topic-${topic.id}`}
                      className={`py-7 space-y-4 transition-colors scroll-mt-6 ${
                        isHighlighted ? 'bg-[#ECF6F8]/55 -mx-4 px-4 rounded-lg' : ''
                      }`}
                    >
                      <div className="space-y-1.5">
                        <h3 className="text-base sm:text-lg font-display font-semibold text-slate-900">
                          {topic.title}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Aplicável a: {formatRolesLine(topic.roles)}
                        </p>
                      </div>

                      <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                        {topic.summary}
                      </p>

                      {/* Editorial Numbered Steps */}
                      {topic.steps && topic.steps.length > 0 && (
                        <ol className="space-y-3.5 pt-1">
                          {topic.steps.map((step, idx) => (
                            <li key={step.title} className="flex items-start gap-3.5">
                              <span className="font-mono tabular-nums text-xs font-semibold text-[#0F4C5C] pt-0.5 w-6 shrink-0">
                                {String(idx + 1).padStart(2, '0')}.
                              </span>
                              <div className="space-y-0.5 min-w-0">
                                <p className="text-sm font-semibold text-slate-900 leading-snug">
                                  {step.title}
                                </p>
                                <p className="text-sm text-slate-600 leading-relaxed">
                                  {step.description}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}

                      {/* Structured Rules Specification Table */}
                      {topic.rules && topic.rules.length > 0 && (
                        <div className="pt-1 overflow-x-auto">
                          <table className="w-full text-left border-collapse border border-slate-200 rounded-lg overflow-hidden">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                                <th className="py-2.5 px-3.5 w-[32%]">Critério</th>
                                <th className="py-2.5 px-3.5 w-[24%]">Parâmetro</th>
                                <th className="py-2.5 px-3.5">Comportamento no sistema</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-sm">
                              {topic.rules.map((rule) => (
                                <tr key={rule.label} className="hover:bg-slate-50/70 transition-colors">
                                  <td className="py-3 px-3.5 font-medium text-slate-900 align-top">
                                    {rule.label}
                                  </td>
                                  <td className="py-3 px-3.5 font-mono tabular-nums text-xs font-semibold text-[#0F4C5C] align-top whitespace-nowrap">
                                    {rule.value}
                                  </td>
                                  <td className="py-3 px-3.5 text-xs sm:text-sm text-slate-600 leading-relaxed align-top">
                                    {rule.detail}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* RBAC Permissions Comparison Table */}
                      {topic.permissions && topic.permissions.length > 0 && (
                        <div className="pt-1 overflow-x-auto">
                          <table className="w-full text-left border-collapse border border-slate-200 rounded-lg overflow-hidden">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                                <th className="py-2.5 px-3.5">Ação no sistema</th>
                                <th className="py-2.5 px-3.5 whitespace-nowrap">Administrador</th>
                                <th className="py-2.5 px-3.5 whitespace-nowrap">Operador</th>
                                <th className="py-2.5 px-3.5 whitespace-nowrap">Visualizador</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-sm">
                              {topic.permissions.map((row) => (
                                <tr key={row.capability} className="hover:bg-slate-50/70 transition-colors">
                                  <td className="py-3 px-3.5 text-xs sm:text-sm font-medium text-slate-900 align-top">
                                    {row.capability}
                                  </td>
                                  <td className="py-3 px-3.5 align-top whitespace-nowrap">
                                    {renderPermissionCell(row.admin)}
                                  </td>
                                  <td className="py-3 px-3.5 align-top whitespace-nowrap">
                                    {renderPermissionCell(row.operator)}
                                  </td>
                                  <td className="py-3 px-3.5 align-top whitespace-nowrap">
                                    {renderPermissionCell(row.viewer)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Quiet Editorial Note */}
                      {topic.note && (
                        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700 leading-relaxed">
                          <Info size={16} className="text-[#0F4C5C] shrink-0 mt-0.5" aria-hidden="true" />
                          <p>{topic.note}</p>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>

              {/* Sequential Module Footer Navigation */}
              <footer className="pt-6 mt-2 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {previousModule ? (
                  <button
                    type="button"
                    onClick={() => handleSelectModule(previousModule.id)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                  >
                    <ArrowLeft size={15} className="shrink-0" />
                    <span>
                      <span className="font-mono tabular-nums text-slate-400 mr-1">{previousModule.index}.</span>
                      {previousModule.shortTitle}
                    </span>
                  </button>
                ) : (
                  <div />
                )}

                {nextModule && (
                  <button
                    type="button"
                    onClick={() => handleSelectModule(nextModule.id)}
                    className="inline-flex items-center justify-end gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-xs sm:text-sm font-medium text-[#0F4C5C] hover:bg-[#ECF6F8] hover:border-[#0F4C5C]/30 transition-colors cursor-pointer"
                  >
                    <span>
                      <span className="font-mono tabular-nums opacity-70 mr-1">{nextModule.index}.</span>
                      {nextModule.shortTitle}
                    </span>
                    <ArrowRight size={15} className="shrink-0" />
                  </button>
                )}
              </footer>
            </div>
          ) : (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                Nenhum módulo disponível para o filtro selecionado.
              </p>
              <button
                type="button"
                onClick={() => setRoleFilter('all')}
                className="px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3B48] transition-colors cursor-pointer"
              >
                Exibir todos os perfis
              </button>
            </div>
          )}
        </div>
      </div>

      <ExecutivePresentationModal
        isOpen={isExecutiveModalOpen}
        onClose={() => setIsExecutiveModalOpen(false)}
        logoUrl={logoUrl}
        productivityWeights={productivityWeights}
        notificationRules={notificationRules}
      />
    </div>
  );
}
