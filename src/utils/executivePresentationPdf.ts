import { jsPDF } from 'jspdf';
import {
  DEFAULT_PRODUCTIVITY_WEIGHTS,
  formatWeightPercent,
  sanitizeProductivityWeights,
  type ProductivityWeightsConfig,
} from '../types/productivityWeights';
import {
  DEFAULT_NOTIFICATION_RULES,
  sanitizeNotificationRules,
  type NotificationRulesConfig,
} from '../types/notificationRules';

export interface ExecutivePresentationOptions {
  logoUrl?: string;
  productivityWeights?: ProductivityWeightsConfig;
  notificationRules?: NotificationRulesConfig;
}

export interface ExecutivePillar {
  index: string;
  title: string;
  summary: string;
}

export interface ExecutiveModuleOverview {
  index: string;
  name: string;
  audience: string;
  summary: string;
  highlights: string[];
}

export interface ExecutiveRbacRow {
  area: string;
  admin: string;
  operator: string;
  viewer: string;
}

export interface ExecutiveComparisonRow {
  dimension: string;
  before: string;
  after: string;
}

export interface ExecutivePresentationData {
  generatedDate: string;
  prazoBase: number;
  toleranciaCorreios: number;
  prazoTotal: number;
  atrasoMinimoLotes: number;
  ncPercentualMinimo: number;
  perdaoAtrasoTexto: string;
  perdaoNcTexto: string;
  weightRecebido: string;
  weightLido: string;
  weightInformado: string;
  pillars: ExecutivePillar[];
  lifecycleStages: { step: string; title: string; detail: string }[];
  modules: ExecutiveModuleOverview[];
  rbacRows: ExecutiveRbacRow[];
  securityItems: { title: string; detail: string }[];
  comparisonRows: ExecutiveComparisonRow[];
  strategicBenefits: { title: string; detail: string }[];
}

export function buildExecutivePresentationData(
  options: ExecutivePresentationOptions = {}
): ExecutivePresentationData {
  const weights = sanitizeProductivityWeights(
    options.productivityWeights || DEFAULT_PRODUCTIVITY_WEIGHTS
  );
  const rules = sanitizeNotificationRules(
    options.notificationRules || DEFAULT_NOTIFICATION_RULES
  );

  const prazoTotal = rules.prazoBaseDias + rules.toleranciaCorreiosDias;
  const now = new Date();
  const generatedDate = now.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const perdaoAtrasoTexto = rules.perdaoAtrasoAtivo
    ? `Ativo após ${rules.perdaoAtrasoDias} dias da data de recebimento`
    : 'Desativado (todas as ocorrências permanecem ativas)';

  const perdaoNcTexto = rules.perdaoNcAtivo
    ? `Ativo após ${rules.perdaoNcDias} dias da data de recebimento`
    : 'Desativado (todas as ocorrências permanecem ativas)';

  const weightRecebido = formatWeightPercent(weights.recebido);
  const weightLido = formatWeightPercent(weights.lido);
  const weightInformado = formatWeightPercent(weights.informado);

  return {
    generatedDate,
    prazoBase: rules.prazoBaseDias,
    toleranciaCorreios: rules.toleranciaCorreiosDias,
    prazoTotal,
    atrasoMinimoLotes: rules.atrasoMinimoLotes,
    ncPercentualMinimo: rules.ncPercentualMinimo,
    perdaoAtrasoTexto,
    perdaoNcTexto,
    weightRecebido,
    weightLido,
    weightInformado,
    pillars: [
      {
        index: '01',
        title: 'Rastreabilidade Integral de Lotes',
        summary:
          'Centraliza o ciclo completo de cada lote de cronotacógrafo — do recebimento físico à leitura, conferência final, controle de prazos postais, recessos e registro de placas irregulares.',
      },
      {
        index: '02',
        title: 'Rigor Metrológico com Câmera Integrada',
        summary:
          'Estação única de Leitura de Disco / Fita com visualização ao vivo de microscópio ou câmera USB, captura fotográfica em resolução nativa e cálculo automático com critérios oficiais.',
      },
      {
        index: '03',
        title: 'Inteligência de Desempenho e Conformidade',
        summary:
          'Transforma dados operacionais em indicadores gerenciais por colaborador e por PAC (Conceitos A/B/C, Lead Time, Níveis de Serviço, risco regulatório e exportação imediata em Excel).',
      },
      {
        index: '04',
        title: 'Governança, Segurança e Continuidade',
        summary:
          'Autenticação institucional com aprovação explícita de acessos, segregação por perfil (RBAC), sincronização em nuvem em tempo real, contingência offline e backup integral em JSON.',
      },
    ],
    lifecycleStages: [
      {
        step: '01',
        title: 'Recebimento',
        detail: `Entrada do lote, cálculo automático do prazo (${rules.prazoBaseDias}d + ${rules.toleranciaCorreiosDias}d Correios) e controle de recessos.`,
      },
      {
        step: '02',
        title: 'Leitura Óptica',
        detail:
          'Inspeção de disco/fita com câmera USB integrada, registro de evidências JPG e validação metrológica em tempo real.',
      },
      {
        step: '03',
        title: 'Conferência',
        detail:
          'Validação formal das placas, registro de não-conformidades e fechamento automático do ciclo operacional do lote.',
      },
      {
        step: '04',
        title: 'Notificação e Gestão',
        detail:
          'Emissão de ofícios padronizados, gestão de defesas, indicadores de desempenho e relatórios oficiais para auditoria.',
      },
    ],
    modules: [
      {
        index: '01',
        name: 'Recebimento e Gestão de Lotes',
        audience: 'Operação diária · Todos os perfis',
        summary:
          'Substitui planilhas dispersas por um painel unificado com alternância entre Tabela compacta e Cards operacionais, busca instantânea e filtros combinados por PAC, status e período.',
        highlights: [
          `Cálculo automático de prazo regulatório (${rules.prazoBaseDias} dias base + ${rules.toleranciaCorreiosDias} dias de tolerância postal = ${prazoTotal} dias), com integração a calendário de feriados e recessos.`,
          'Importação em massa de planilhas Excel (.xlsx, .xls ou .csv) com detecção de duplicidades e cadastro automático de novos PACs e colaboradores.',
          'Ficha Cadastral de PACs com múltiplos contatos por função (Administrativo, Técnico, Gerente, Proprietário) e atalhos diretos para WhatsApp, Telefone, E-mail e cópia de CNPJ.',
        ],
      },
      {
        index: '02',
        name: 'Leitura de Disco / Fita (Ensaio Metrológico)',
        audience: 'Bancada técnica · Todos os perfis',
        summary:
          'Ambiente dedicado em tela única (50% câmera / 50% cálculo em tempo real, com menu lateral recolhível automaticamente) para leitura precisa de discos diagrama e fitas de cronotacógrafo.',
        highlights: [
          'Seleção de câmeras e microscópios USB conectados com visualização integral sem cortes nas bordas e captura limpa em JPG (resolução nativa) em 1 clique.',
          'Detecção automática pelo micrômetro: Modo Disco (1 a 6.000, calculando simultaneamente 125, 140 e 180 km/h) e Modo Fita (acima de 6.000, com campo de frequência/pulsos).',
          'Verificação prioritária de Deslocamento de Disco (Base ou Topo) com limite de 4,00 km e orientação pronta para lançamento de Registro Irregular no portal oficial.',
        ],
      },
      {
        index: '03',
        name: 'Estatísticas e Desempenho',
        audience: 'Diretoria e coordenação · Todos os perfis',
        summary:
          'Consolida produtividade da equipe interna, níveis de serviço do fluxo operacional e diagnóstico técnico-regulatório completo de toda a rede de PACs.',
        highlights: [
          'Faixa Executiva com Taxa de Vazão, Nível de Serviço (Recebido → Lido e Lido → Informado), ciclo total médio e gargalo atual de lotes aguardando fechamento.',
          `Produtividade ponderada por colaborador com pesos configuráveis pela administração (atualmente: ${weightRecebido} Recebidos · ${weightLido} Lidos · ${weightInformado} Informados).`,
          'Central de Desempenho, Qualidade e Conformidade por PAC: Score 0 a 100 (Conceitos A, B e C), Lead Time de envio, Principal Não-Conformidade, alerta de inatividade (>30 dias), Gráfico de Evolução, Raio-X individual e exportação Excel.',
        ],
      },
      {
        index: '04',
        name: 'Notificações Regulatórias, Defesas e Relatórios',
        audience: 'Conformidade e fiscalização · Operação e Gestão',
        summary:
          'Automatiza a identificação de postos sujeitos a notificação e padroniza a emissão de ofícios oficiais com histórico integral para auditoria.',
        highlights: [
          `Gatilhos parametrizáveis: a partir de ${rules.atrasoMinimoLotes} entregas em atraso ou ${rules.ncPercentualMinimo}% de placas não-conformes, com modelos de ofício customizáveis e enquadramentos legais vinculados.`,
          `Perdão automático configurável por prazo (Atrasos: ${perdaoAtrasoTexto}; NCs: ${perdaoNcTexto}), mantendo todas as ocorrências registradas no histórico de auditoria do PAC.`,
          'Emissão de ofícios oficiais com brasão e assinaturas autorizadas, registro integral de defesas recebidas e Relatório Consolidado do PAC em PDF/Impressão e Excel multiabas.',
        ],
      },
    ],
    rbacRows: [
      {
        area: 'Recebimento e Gestão de Lotes',
        admin: 'Completo (inclui excluir)',
        operator: 'Receber e editar',
        viewer: 'Somente leitura',
      },
      {
        area: 'Leitura de Disco / Fita (Câmera)',
        admin: 'Acesso completo',
        operator: 'Acesso completo',
        viewer: 'Acesso completo',
      },
      {
        area: 'Ficha Cadastral e Contatos de PACs',
        admin: 'Completo (inclui excluir)',
        operator: 'Cadastrar e editar',
        viewer: 'Somente leitura',
      },
      {
        area: 'Estatísticas, Desempenho e Raio-X',
        admin: 'Completo + Ajustar Pesos',
        operator: 'Consulta e exportação',
        viewer: 'Consulta e exportação',
      },
      {
        area: 'Notificações, Ofícios e Defesas',
        admin: 'Completo (inclui excluir)',
        operator: 'Emitir e registrar defesas',
        viewer: 'Somente leitura',
      },
      {
        area: 'Regras, Modelos, Recessos e Logo',
        admin: 'Exclusivo (protegido)',
        operator: 'Restrito a PACs',
        viewer: 'Bloqueado',
      },
      {
        area: 'Controle de Acessos e Backup JSON',
        admin: 'Exclusivo',
        operator: 'Bloqueado',
        viewer: 'Bloqueado',
      },
    ],
    securityItems: [
      {
        title: 'Autenticação Google com Aprovação Explícita',
        detail:
          'Todo novo usuário entra automaticamente como Pendente até revisão de um Administrador, com suporte a pré-aprovação de e-mails institucionais e revogação imediata.',
      },
      {
        title: 'Segurança Aplicada no Servidor (Firestore Rules)',
        detail:
          'Permissões de leitura, criação, edição e exclusão são validadas diretamente no banco de dados, impedindo escalação de privilégios ou exclusões não autorizadas.',
      },
      {
        title: 'Nuvem em Tempo Real com Contingência Offline',
        detail:
          'Sincronização imediata entre toda a equipe com carregamento otimizado sob demanda e Modo Local Offline disponível para continuidade em caso de indisponibilidade de rede.',
      },
      {
        title: 'Backup Integral e Manual Interativo Integrado',
        detail:
          'Exportação e restauração completa da base em arquivo JSON pelo Administrador, além de Tutorial interativo pesquisável e filtrado por perfil dentro do próprio aplicativo.',
      },
    ],
    comparisonRows: [
      {
        dimension: 'Controle de Lotes e Prazos',
        before: 'Planilhas paralelas sujeitas a fórmulas quebradas e contagem manual de feriados.',
        after: `Base única em nuvem com cálculo automático de prazo postal (${rules.prazoBaseDias}d + ${rules.toleranciaCorreiosDias}d) e recessos.`,
      },
      {
        dimension: 'Leitura de Disco e Fita',
        before: 'Softwares isolados de câmera, calculadoras externas e anotação manual de desvios.',
        after: 'Tela integrada 50/50 com câmera USB, foto JPG em 1 clique e laudo instantâneo.',
      },
      {
        dimension: 'Notificações e Auditoria',
        before: 'Redação manual de ofícios e dificuldade para rastrear ocorrências perdoadas ou defesas.',
        after: 'Ofícios oficiais gerados com dados reais, perdão automático e histórico auditável.',
      },
      {
        dimension: 'Visão da Diretoria',
        before: 'Consolidação lenta no fim do mês sem visibilidade em tempo real de gargalos.',
        after: 'Painel instantâneo de Desempenho, Nível de Serviço, Score A/B/C e Ranking de PACs.',
      },
      {
        dimension: 'Comunicação com Postos (PACs)',
        before: 'Contatos espalhados em agendas pessoais, e-mails antigos e arquivos locais.',
        after: 'Ficha unificada com múltiplos contatos por função e atalho imediato WhatsApp/E-mail.',
      },
      {
        dimension: 'Governança de Acessos',
        before: 'Arquivos compartilhados sem trilha de permissão nem bloqueio contra exclusão acidental.',
        after: 'Perfis Administrador, Operador e Visualizador com validação rigorosa no servidor.',
      },
    ],
    strategicBenefits: [
      {
        title: 'Redução de Erros e Retrabalho',
        detail:
          'Elimina digitação duplicada e cálculos manuais na leitura metrológica, prazos reguladores e montagem de ofícios.',
      },
      {
        title: 'Padronização Jurídica e Técnica',
        detail:
          'Garante uniformidade institucional nos enquadramentos legais, critérios de aprovação e relatórios apresentados em fiscalizações.',
      },
      {
        title: 'Decisão Baseada em Evidências',
        detail:
          'Fornece à Diretoria visão objetiva de gargalos internos, produtividade ponderada da equipe e risco regulatório por PAC.',
      },
      {
        title: 'Autonomia Administrativa Total',
        detail:
          'Prazos, regras de perdão, pesos de produtividade, modelos de ofício, brasão e assinaturas são ajustados sem depender de reprogramação.',
      },
    ],
  };
}

/**
 * Normalizes non-WinAnsi Unicode punctuation for jsPDF built-in Helvetica
 * while preserving all Portuguese accented characters (ISO-8859-1 / WinAnsi).
 */
function pdfSafe(text: string): string {
  return (text || '')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/—/g, ' - ')
    .replace(/–/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/·/g, '|');
}

function addLogoIfSupported(
  doc: jsPDF,
  logoUrl: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (!logoUrl || !logoUrl.startsWith('data:image/')) return false;
  try {
    const isPng = logoUrl.startsWith('data:image/png');
    const isJpeg =
      logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg');
    if (!isPng && !isJpeg) return false;
    doc.addImage(logoUrl, isPng ? 'PNG' : 'JPEG', x, y, w, h, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

export function generateExecutivePresentationPdf(
  options: ExecutivePresentationOptions = {}
): string {
  const data = buildExecutivePresentationData(options);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const PAGE_W = 210;
  const PAGE_H = 297;
  const M = 18;
  const CW = PAGE_W - M * 2; // 174mm
  const TOTAL_PAGES = 5;

  // Color palette (RGB tuples)
  const PETROL: [number, number, number] = [15, 76, 92]; // #0F4C5C
  const PETROL_DARK: [number, number, number] = [11, 59, 72]; // #0B3B48
  const PETROL_TINT: [number, number, number] = [236, 246, 248]; // #ECF6F8
  const INK: [number, number, number] = [15, 23, 42]; // #0F172A
  const SLATE: [number, number, number] = [71, 85, 105]; // #475569
  const MUTED: [number, number, number] = [100, 116, 139]; // #64748B
  const BORDER: [number, number, number] = [226, 232, 240]; // #E2E8F0
  const SURFACE: [number, number, number] = [248, 250, 252]; // #F8FAFC
  const WHITE: [number, number, number] = [255, 255, 255];
  const EMERALD: [number, number, number] = [4, 120, 87]; // #047857

  const drawRunningChrome = (pageNum: number, sectionLabel: string) => {
    doc.setFillColor(...PETROL);
    doc.rect(0, 0, PAGE_W, 2.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PETROL);
    doc.text(pdfSafe('LOTES ENSAIO | IPEM-PR'), M, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(pdfSafe(sectionLabel), PAGE_W - M, 12, { align: 'right' });

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.line(M, 15, PAGE_W - M, 15);

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.line(M, PAGE_H - 14, PAGE_W - M, PAGE_H - 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(
      pdfSafe(`Apresentação Executiva para a Diretoria | Emitido em ${data.generatedDate}`),
      M,
      PAGE_H - 9
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE);
    doc.text(`Página ${pageNum} de ${TOTAL_PAGES}`, PAGE_W - M, PAGE_H - 9, {
      align: 'right',
    });
  };

  const drawSectionHeading = (num: string, title: string, y: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...PETROL);
    doc.text(`SEÇÃO ${num}`, M, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(title), M, y + 6);

    doc.setDrawColor(...PETROL);
    doc.setLineWidth(0.5);
    doc.line(M, y + 8.5, M + 22, y + 8.5);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.line(M + 22, y + 8.5, PAGE_W - M, y + 8.5);

    return y + 14;
  };

  // ===========================================================================
  // PAGE 1: CAPA INSTITUCIONAL & SUMÁRIO EXECUTIVO
  // ===========================================================================
  doc.setFillColor(...PETROL);
  doc.rect(0, 0, PAGE_W, 92, 'F');

  doc.setFillColor(...PETROL_DARK);
  doc.rect(0, 88, PAGE_W, 4, 'F');

  const logoRendered = addLogoIfSupported(doc, options.logoUrl, M, 15, 16, 16);
  if (!logoRendered) {
    doc.setFillColor(...WHITE);
    doc.roundedRect(M, 15, 13, 13, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...PETROL);
    doc.text('IP', M + 6.5, 23.2, { align: 'center' });
  }

  const brandTextX = logoRendered ? M + 20 : M + 17;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text('IPEM-PR', brandTextX, 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(210, 232, 238);
  doc.text(pdfSafe('Gestão Operacional, Metrológica e Regulatória'), brandTextX, 25.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(186, 224, 234);
  doc.text(pdfSafe('APRESENTAÇÃO EXECUTIVA PARA A DIRETORIA'), M, 41);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...WHITE);
  const coverTitleLines = doc.splitTextToSize(
    pdfSafe('Lotes Ensaio: Plataforma Integrada de Gestão de Cronotacógrafos'),
    CW
  );
  doc.text(coverTitleLines, M, 50);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(225, 240, 245);
  const coverSubLines = doc.splitTextToSize(
    pdfSafe(
      'Controle ponta a ponta de recebimento de lotes, leitura óptica de disco e fita com câmera integrada, inteligência de desempenho de PACs e conformidade regulatória.'
    ),
    CW
  );
  doc.text(coverSubLines, M, 68);

  let y = 101;
  doc.setFillColor(...SURFACE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(M, y, CW, 17, 2, 2, 'FD');

  const metaCols = [
    { label: 'INSTITUIÇÃO', value: 'IPEM-PR' },
    { label: 'PÚBLICO-ALVO', value: 'Diretoria e Gestão' },
    { label: 'ARQUITETURA', value: 'Nuvem + Contingência Offline' },
    { label: 'DATA DE EMISSÃO', value: data.generatedDate },
  ];
  const metaColW = CW / 4;
  metaCols.forEach((col, i) => {
    const cx = M + i * metaColW + 4;
    if (i > 0) {
      doc.setDrawColor(...BORDER);
      doc.line(M + i * metaColW, y + 3, M + i * metaColW, y + 14);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...MUTED);
    doc.text(pdfSafe(col.label), cx, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(col.value), cx, y + 12);
  });

  y = drawSectionHeading('01', 'Sumário Executivo e Propósito Estratégico', 130);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.setTextColor(...SLATE);
  const intro1 = doc.splitTextToSize(
    pdfSafe(
      'O aplicativo Lotes Ensaio foi desenvolvido sob medida para modernizar, padronizar e dar total rastreabilidade à operação de recebimento, leitura metrológica, conferência e fiscalização de lotes de ensaios de cronotacógrafos enviados pelos Postos de Atendimento Credenciados (PACs).'
    ),
    CW
  );
  doc.text(intro1, M, y);
  y += intro1.length * 4.8 + 3;

  const intro2 = doc.splitTextToSize(
    pdfSafe(
      'Em vez de depender de planilhas fragmentadas, cálculos manuais de prazos e leitura desintegrada de discos e fitas, a plataforma reúne em um único ambiente seguro toda a cadeia operacional — gerando indicadores confiáveis em tempo real para apoio direto à tomada de decisão da Diretoria.'
    ),
    CW
  );
  doc.text(intro2, M, y);
  y += intro2.length * 4.8 + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text(pdfSafe('Quatro Pilares de Valor da Plataforma'), M, y);
  y += 5;

  const cardGap = 5;
  const cardW = (CW - cardGap) / 2;
  const cardH = 38;

  data.pillars.forEach((pillar, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = M + col * (cardW + cardGap);
    const cy = y + row * (cardH + cardGap);

    doc.setFillColor(...WHITE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.35);
    doc.roundedRect(cx, cy, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PETROL);
    doc.text(pillar.index, cx + 5, cy + 7.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(pillar.title), cx + 11, cy + 7.5);

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(cx + 5, cy + 10.5, cx + cardW - 5, cy + 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE);
    const lines = doc.splitTextToSize(pdfSafe(pillar.summary), cardW - 10);
    doc.text(lines, cx + 5, cy + 16);
  });

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.line(M, PAGE_H - 14, PAGE_W - M, PAGE_H - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(
    pdfSafe('Lotes Ensaio | IPEM-PR | Documento Institucional de Apresentação'),
    M,
    PAGE_H - 9
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...SLATE);
  doc.text(`Página 1 de ${TOTAL_PAGES}`, PAGE_W - M, PAGE_H - 9, { align: 'right' });

  // ===========================================================================
  // PAGE 2: FLUXO OPERACIONAL & MÓDULOS PRINCIPAIS (PARTE 1)
  // ===========================================================================
  doc.addPage();
  drawRunningChrome(2, 'Fluxo Operacional e Módulos de Operação');

  y = drawSectionHeading('02', 'Ciclo de Vida do Lote (Fluxo Ponta a Ponta)', 25);

  const stageGap = 4;
  const stageW = (CW - stageGap * 3) / 4;
  const stageH = 34;

  data.lifecycleStages.forEach((st, i) => {
    const sx = M + i * (stageW + stageGap);
    doc.setFillColor(...(i === 3 ? PETROL_TINT : SURFACE));
    doc.setDrawColor(...(i === 3 ? PETROL : BORDER));
    doc.setLineWidth(0.35);
    doc.roundedRect(sx, y, stageW, stageH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PETROL);
    doc.text(`ETAPA ${st.step}`, sx + 3.5, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(st.title), sx + 3.5, y + 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    const stLines = doc.splitTextToSize(pdfSafe(st.detail), stageW - 7);
    doc.text(stLines, sx + 3.5, y + 17);

    if (i < 3) {
      const ax = sx + stageW + 0.8;
      const ay = y + stageH / 2;
      doc.setDrawColor(...PETROL);
      doc.setLineWidth(0.45);
      doc.line(ax, ay, ax + 2.2, ay);
      doc.line(ax + 1.5, ay - 1, ax + 2.4, ay);
      doc.line(ax + 1.5, ay + 1, ax + 2.4, ay);
    }
  });

  y += stageH + 11;

  const drawModuleBlock = (mod: ExecutiveModuleOverview, startY: number): number => {
    let curY = startY;

    doc.setFillColor(...PETROL_TINT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(M, curY, CW, 12, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...PETROL);
    doc.text(pdfSafe(`${mod.index}. ${mod.name}`), M + 4, curY + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE);
    doc.text(pdfSafe(mod.audience), PAGE_W - M - 4, curY + 7.5, { align: 'right' });

    curY += 17;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.3);
    doc.setTextColor(...INK);
    const sumLines = doc.splitTextToSize(pdfSafe(mod.summary), CW);
    doc.text(sumLines, M, curY);
    curY += sumLines.length * 4.5 + 3.5;

    mod.highlights.forEach((hl) => {
      doc.setFillColor(...PETROL);
      doc.circle(M + 2, curY - 1.2, 0.9, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...SLATE);
      const hlLines = doc.splitTextToSize(pdfSafe(hl), CW - 7);
      doc.text(hlLines, M + 6, curY);
      curY += hlLines.length * 4.2 + 2.8;
    });

    return curY + 5;
  };

  y = drawSectionHeading('03', 'Módulos Operacionais Centrais', y);
  y = drawModuleBlock(data.modules[0], y);
  y = drawModuleBlock(data.modules[1], y);

  if (y < PAGE_H - 42) {
    doc.setFillColor(...SURFACE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(M, y, CW, 24, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...PETROL);
    doc.text(pdfSafe('PARÂMETROS OFICIAIS EMBARCADOS NA LEITURA DE DISCO / FITA'), M + 4, y + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE);
    const metLines = doc.splitTextToSize(
      pdfSafe(
        'Velocidade de referência fixa (50 km/h) | Pontos de calibração internos: 125 km/h (3320), 140 km/h (3040) e 180 km/h (3000) | Tolerância de deslocamento de disco (Base e Topo): até 4,00 km | Captura limpa em JPEG 0.92 com data e hora automáticas no arquivo.'
      ),
      CW - 8
    );
    doc.text(metLines, M + 4, y + 12.5);
  }

  // ===========================================================================
  // PAGE 3: INTELIGÊNCIA GERENCIAL & GESTÃO REGULATÓRIA
  // ===========================================================================
  doc.addPage();
  drawRunningChrome(3, 'Inteligência Gerencial e Conformidade Regulatória');

  y = drawSectionHeading('04', 'Desempenho, Nível de Serviço e Fiscalização', 25);
  y = drawModuleBlock(data.modules[2], y);
  y = drawModuleBlock(data.modules[3], y);

  doc.setFillColor(...SURFACE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.roundedRect(M, y + 2, CW, 42, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...PETROL);
  doc.text(pdfSafe('PARÂMETROS ATIVOS CONFIGURADOS NA PLATAFORMA'), M + 5, y + 9.5);

  const paramGrid = [
    {
      k: 'Prazo Oficial do PAC',
      v: `${data.prazoBase}d base + ${data.toleranciaCorreios}d Correios = ${data.prazoTotal} dias`,
    },
    {
      k: 'Gatilho de Notificação',
      v: `${data.atrasoMinimoLotes} lotes em atraso ou >= ${data.ncPercentualMinimo}% de NCs`,
    },
    {
      k: 'Pesos de Produtividade',
      v: `Recebido ${data.weightRecebido} | Lido ${data.weightLido} | Informado ${data.weightInformado}`,
    },
    {
      k: 'Perdão Automático',
      v: `Atraso: ${data.perdaoAtrasoTexto} | NC: ${data.perdaoNcTexto}`,
    },
  ];

  let py = y + 16;
  paramGrid.forEach((row) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(`${row.k}:`), M + 5, py);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE);
    const valLines = doc.splitTextToSize(pdfSafe(row.v), CW - 54);
    doc.text(valLines, M + 48, py);
    py += Math.max(5.8, valLines.length * 4.2 + 1.8);
  });

  // ===========================================================================
  // PAGE 4: GOVERNANÇA, SEGURANÇA E ARQUITETURA
  // ===========================================================================
  doc.addPage();
  drawRunningChrome(4, 'Governança, Segurança e Arquitetura');

  y = drawSectionHeading('05', 'Matriz de Perfis e Controle de Acessos (RBAC)', 25);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(...SLATE);
  const rbacIntro = doc.splitTextToSize(
    pdfSafe(
      'Cada colaborador recebe exatamente o nível de autonomia adequado à sua função, protegendo cadastros sensíveis, regras regulatórias e exclusões definitivas contra ações acidentais.'
    ),
    CW
  );
  doc.text(rbacIntro, M, y);
  y += rbacIntro.length * 4.5 + 5;

  const colWidths = [60, 38, 40, 36]; // sums to 174
  const headers = ['Módulo / Recurso', 'Administrador', 'Operador', 'Visualizador'];

  doc.setFillColor(...PETROL);
  doc.rect(M, y, CW, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...WHITE);

  let hx = M;
  headers.forEach((h, i) => {
    doc.text(pdfSafe(h), hx + 3, y + 6);
    hx += colWidths[i];
  });
  y += 9;

  data.rbacRows.forEach((row, idx) => {
    const rowH = 9.5;
    doc.setFillColor(...(idx % 2 === 0 ? WHITE : SURFACE));
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.rect(M, y, CW, rowH, 'FD');

    const cells = [row.area, row.admin, row.operator, row.viewer];
    let cx = M;
    cells.forEach((val, ci) => {
      doc.setFont('helvetica', ci === 0 ? 'bold' : 'normal');
      doc.setFontSize(8);
      if (val === 'Bloqueado') {
        doc.setTextColor(...MUTED);
      } else if (ci === 1) {
        doc.setTextColor(...PETROL);
      } else {
        doc.setTextColor(...INK);
      }
      doc.text(pdfSafe(val), cx + 3, y + 6.1);
      cx += colWidths[ci];
    });
    y += rowH;
  });

  y += 12;

  y = drawSectionHeading('06', 'Segurança, Infraestrutura e Continuidade', y);

  const secCardW = (CW - 5) / 2;
  const secCardH = 38;
  data.securityItems.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const sx = M + col * (secCardW + 5);
    const sy = y + row * (secCardH + 5);

    doc.setFillColor(...WHITE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.35);
    doc.roundedRect(sx, sy, secCardW, secCardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...PETROL);
    doc.text(pdfSafe(item.title), sx + 4.5, sy + 7.5);

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(sx + 4.5, sy + 10.2, sx + secCardW - 4.5, sy + 10.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...SLATE);
    const lines = doc.splitTextToSize(pdfSafe(item.detail), secCardW - 9);
    doc.text(lines, sx + 4.5, sy + 15.5);
  });

  // ===========================================================================
  // PAGE 5: IMPACTO INSTITUCIONAL & BENEFÍCIOS PARA A DIRETORIA
  // ===========================================================================
  doc.addPage();
  drawRunningChrome(5, 'Impacto Institucional e Ganhos para a Diretoria');

  y = drawSectionHeading('07', 'Evolução Operacional: Antes vs. Depois da Plataforma', 25);

  const cmpCols = [42, 66, 66];
  doc.setFillColor(...PETROL);
  doc.rect(M, y, CW, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...WHITE);
  doc.text(pdfSafe('Dimensão'), M + 3, y + 6);
  doc.text(pdfSafe('Cenário Anterior (Manual)'), M + cmpCols[0] + 3, y + 6);
  doc.text(pdfSafe('Com a Plataforma Lotes Ensaio'), M + cmpCols[0] + cmpCols[1] + 3, y + 6);
  y += 9;

  data.comparisonRows.forEach((row, idx) => {
    const dimLines = doc.splitTextToSize(pdfSafe(row.dimension), cmpCols[0] - 5);
    const befLines = doc.splitTextToSize(pdfSafe(row.before), cmpCols[1] - 6);
    const aftLines = doc.splitTextToSize(pdfSafe(row.after), cmpCols[2] - 6);
    const maxLines = Math.max(dimLines.length, befLines.length, aftLines.length);
    const rowH = Math.max(12, maxLines * 4 + 5);

    doc.setFillColor(...(idx % 2 === 0 ? WHITE : SURFACE));
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.rect(M, y, CW, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...INK);
    doc.text(dimLines, M + 3, y + 5.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(befLines, M + cmpCols[0] + 3, y + 5.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...EMERALD);
    doc.text(aftLines, M + cmpCols[0] + cmpCols[1] + 3, y + 5.2);

    y += rowH;
  });

  y += 10;

  y = drawSectionHeading('08', 'Benefícios Estratégicos Consolidados', y);

  const benW = (CW - 5) / 2;
  const benH = 26;
  data.strategicBenefits.forEach((ben, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = M + col * (benW + 5);
    const by = y + row * (benH + 4);

    doc.setFillColor(...SURFACE);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(bx, by, benW, benH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...INK);
    doc.text(pdfSafe(ben.title), bx + 4, by + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(...SLATE);
    const lines = doc.splitTextToSize(pdfSafe(ben.detail), benW - 8);
    doc.text(lines, bx + 4, by + 12.5);
  });

  const closeY = PAGE_H - 42;
  doc.setFillColor(...PETROL);
  doc.roundedRect(M, closeY, CW, 22, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text(pdfSafe('Síntese para Decisão da Diretoria'), M + 5, closeY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(220, 238, 244);
  const closeLines = doc.splitTextToSize(
    pdfSafe(
      'A plataforma encontra-se pronta para operação contínua em nuvem, com governança de acessos, rastreabilidade de ponta a ponta, estação metrológica integrada e autonomia total de parametrização pela equipe administrativa do IPEM-PR.'
    ),
    CW - 10
  );
  doc.text(closeLines, M + 5, closeY + 13.5);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `Apresentacao_Executiva_Gestao_de_Lotes_IPEM-PR_${dateStamp}.pdf`;
  const pdfBlob = doc.output('blob');
  const blobUrl = URL.createObjectURL(pdfBlob);

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);

  return filename;
}
