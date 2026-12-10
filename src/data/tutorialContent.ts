export type TutorialRole = 'ADMIN' | 'OPERADOR' | 'VISUALIZADOR';
export type TutorialRoleFilter = 'all' | TutorialRole;
export type AppNavTab = 'dashboard' | 'reading' | 'stats' | 'notifications' | 'config' | 'users' | 'tutorial';

export interface TutorialStep {
  title: string;
  description: string;
}

export interface TutorialRuleRow {
  label: string;
  value: string;
  detail: string;
}

export interface TutorialPermissionRow {
  capability: string;
  admin: string;
  operator: string;
  viewer: string;
}

export interface TutorialTopic {
  id: string;
  title: string;
  summary: string;
  roles: TutorialRole[];
  keywords: string[];
  steps?: TutorialStep[];
  rules?: TutorialRuleRow[];
  permissions?: TutorialPermissionRow[];
  note?: string;
}

export interface TutorialShortcut {
  label: string;
  targetTab: AppNavTab;
  allowedRoles: TutorialRole[];
  restrictedLabel: string;
}

export interface TutorialModule {
  id: 'dashboard' | 'reading' | 'pacs' | 'notifications' | 'stats' | 'config' | 'users' | 'storage';
  index: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  roles: TutorialRole[];
  keywords: string[];
  shortcut?: TutorialShortcut;
  topics: TutorialTopic[];
}

export const ROLE_LABELS: Record<TutorialRole, string> = {
  ADMIN: 'Administrador',
  OPERADOR: 'Operador',
  VISUALIZADOR: 'Visualizador'
};

export function normalizeSearchText(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const TUTORIAL_MODULES: TutorialModule[] = [
  {
    id: 'dashboard',
    index: '01',
    title: 'Recebimento e Gestão de Lotes',
    shortTitle: 'Recebimento de Lotes',
    subtitle: 'Rotina diária de recebimento, leitura, conferência, cálculo de prazos e importação em massa de lotes de ensaios.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'dashboard', 'gestao de lotes', 'lotes', 'recebimento', 'ensaios', 'prazo', '17 dias', '10 dias', '7 dias', 'correios',
      'atraso', 'tolerancia', 'tabela', 'cards', 'excel', 'xlsx', 'csv', 'planilha', 'producao',
      'filtros', 'lido', 'conferido', 'informado', 'recesso', 'feriado', 'importar'
    ],
    shortcut: {
      label: 'Abrir Recebimento de Lotes',
      targetTab: 'dashboard',
      allowedRoles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
      restrictedLabel: ''
    },
    topics: [
      {
        id: 'dashboard-fluxo',
        title: 'Registro manual e fluxo operacional do lote',
        summary: 'Todo lote percorre três marcos internos — Recebido, Lido e Informado (Conferido). Quando a etapa de conferência é preenchida, o lote passa automaticamente para o status Finalizado.',
        roles: ['ADMIN', 'OPERADOR'],
        keywords: ['novo lote', 'receber', 'editar', 'lido', 'informado', 'conferido', 'finalizado', 'fluxo', 'nao-conformidade', 'placas'],
        steps: [
          {
            title: 'Iniciar um novo recebimento',
            description: 'No topo de Recebimento de Lotes, clique em "Novo Lote" para abrir o formulário de registro.'
          },
          {
            title: 'Informar PAC, período e volume',
            description: 'Selecione o Posto de Atendimento (PAC), preencha Período Inicial, Período Final, número total de ensaios e a data/responsável pelo recebimento.'
          },
          {
            title: 'Avançar etapas direto pelo card ou edição',
            description: 'Na visualização em Cards, clique nas etapas Lido ou Informado para focar imediatamente no preenchimento da etapa pendente.'
          },
          {
            title: 'Registrar placas não-conformes quando houver',
            description: 'Na seção de não-conformidades do lote, clique em Incluir, escolha o motivo técnico e informe as placas afetadas.'
          }
        ]
      },
      {
        id: 'dashboard-prazos',
        title: 'Regra de prazo de entrega (10d + 7d Correios) e recessos',
        summary: 'O prazo regular do PAC é calculado a partir da data inicial do período do lote, somando a margem postal e eventuais ampliações de feriados ou recessos configurados.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['prazo', '10 dias', '7 dias', '17 dias', 'correios', 'tolerancia', 'atraso', 'alerta', 'fora do prazo', 'recesso', 'feriado', 'isencao'],
        rules: [
          {
            label: 'Prazo base do PAC',
            value: '10 dias corridos',
            detail: 'Contados a partir da data inicial informada no lote.'
          },
          {
            label: 'Tolerância postal (Correios)',
            value: '+7 dias (total 17d)',
            detail: 'O alerta de atraso em Recebimento de Lotes só é exibido quando o recebimento ultrapassa a data limite de tolerância.'
          },
          {
            label: 'Recessos e feriados ativos',
            value: 'Ampliação ou abono',
            detail: 'Períodos cadastrados em Configurações → Prazos e Recessos adicionam dias extras ao limite ou abonam atrasos no intervalo.'
          },
          {
            label: 'Marcação manual de isenção',
            value: 'Exceção por lote',
            detail: 'Quando necessário, a caixa de controle de prazo no formulário permite tratar casos específicos.'
          }
        ]
      },
      {
        id: 'dashboard-visualizacao',
        title: 'Alternância entre Tabela e Cards, busca e importação Excel',
        summary: 'Escolha o formato de leitura ideal para sua rotina e combine filtros de texto, PAC, status e intervalo de datas.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['tabela', 'cards', 'visualizacao', 'buscar', 'filtrar', 'periodo', 'excel', 'planilha', 'producao', 'importacao'],
        steps: [
          {
            title: 'Alternar entre visualização em Tabela e Cards',
            description: 'Use o seletor no canto superior da listagem para alternar entre a Tabela compacta (melhor para conferência rápida de vários lotes) e os Cards detalhados (melhor para acompanhar o fluxo interno passo a passo).'
          },
          {
            title: 'Aplicar filtros combinados',
            description: 'Filtre simultaneamente por busca livre, PAC específico, status do lote e intervalo de datas sem recarregar a página.'
          },
          {
            title: 'Importar planilha Excel em lote (Administrador)',
            description: 'Em Configurações → Importar, envie arquivos .xlsx, .xls ou .csv (ou link) contendo a aba exatamente nomeada como "PRODUÇÃO". O sistema detecta duplicidades e cria automaticamente PACs e colaboradores novos.'
          }
        ]
      }
    ]
  },
  {
    id: 'pacs',
    index: '02',
    title: 'Ficha Cadastral e Contatos de PACs',
    shortTitle: 'Ficha e Contatos de PACs',
    subtitle: 'Acesso imediato aos dados cadastrais e múltiplos contatos do PAC direto por Recebimento de Lotes, com atalhos de comunicação e controle de permissão.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'pac', 'ficha', 'cadastro', 'contato', 'contatos', 'telefone', 'ligar', 'whatsapp', 'zap',
      'email', 'e-mail', 'copiar', 'cnpj', 'razao social', 'nome amigavel', 'administrativo',
      'tecnico', 'gerente', 'proprietario', 'editar pac', 'excluir pac', 'gerenciar pacs'
    ],
    shortcut: {
      label: 'Abrir Gerenciar PACs',
      targetTab: 'config',
      allowedRoles: ['ADMIN', 'OPERADOR'],
      restrictedLabel: 'Edição restrita a Administradores e Operadores. Visualizadores consultam a ficha clicando no nome do PAC em Recebimento de Lotes.'
    },
    topics: [
      {
        id: 'pacs-consulta-dashboard',
        title: 'Como abrir a ficha cadastral em Recebimento de Lotes',
        summary: 'Para entrar em contato rapidamente com um posto durante a análise de um lote, basta clicar diretamente sobre o nome do PAC na fila de Recebimento de Lotes.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['abrir ficha', 'clicar pac', 'card', 'tabela', 'whatsapp', 'email', 'telefone', 'copiar', 'contato rapido'],
        steps: [
          {
            title: 'Clique no nome do PAC no Card ou na Tabela',
            description: 'Em qualquer visualização de Recebimento de Lotes, o nome do PAC possui um ícone discreto de telefone indicando abertura rápida da ficha cadastral.'
          },
          {
            title: 'Consulte dados oficiais e copie o CNPJ',
            description: 'O modal apresenta Nome Amigável, Razão Social e CNPJ com botão dedicado para copiar o CNPJ com um clique.'
          },
          {
            title: 'Acione o contato desejado pelos atalhos rápidos',
            description: 'Cada contato cadastrado disponibiliza quatro ações diretas: abrir conversa no WhatsApp, iniciar ligação telefônica, abrir e-mail ou copiar nome, função, telefone e e-mail para a área de transferência.'
          }
        ]
      },
      {
        id: 'pacs-multiplos-contatos',
        title: 'Múltiplos contatos e funções pré-definidas',
        summary: 'Cada PAC pode manter quantos contatos forem necessários, organizados pela função exercida no posto para direcionar cada assunto à pessoa certa.',
        roles: ['ADMIN', 'OPERADOR'],
        keywords: ['multiplos contatos', 'funcoes', 'administrativo', 'tecnico', 'gerente', 'proprietario', 'outro', 'adicionar contato'],
        rules: [
          {
            label: 'Dados cadastrais base',
            value: 'Nome + Razão + CNPJ',
            detail: 'Nome Amigável obrigatório para identificação nas telas; Razão Social e CNPJ com máscara automática usados nas notificações.'
          },
          {
            label: 'Funções pré-definidas',
            value: '4 perfis + Outro',
            detail: 'Administrativo, Técnico, Gerente e Proprietário, além da opção "Outro" para informar um cargo personalizado.'
          },
          {
            label: 'Campos por contato',
            value: 'Nome, Função, Tel, E-mail',
            detail: 'Máscara automática para telefone fixo ou celular brasileiro e validação antes de salvar.'
          },
          {
            label: 'Sincronização imediata',
            value: 'Sem leituras extras',
            detail: 'Os contatos ficam armazenados dentro do cadastro do próprio PAC, abrindo instantaneamente em Recebimento de Lotes.'
          }
        ]
      },
      {
        id: 'pacs-permissoes',
        title: 'Onde editar e regra de exclusão de PACs',
        summary: 'Analistas têm autonomia para manter os contatos atualizados sem expor configurações sensíveis nem permitir exclusões acidentais.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['permissao pac', 'editar', 'excluir', 'administrador', 'operador', 'visualizador', 'gerenciar pacs'],
        permissions: [
          {
            capability: 'Consultar ficha e usar atalhos (WhatsApp, E-mail, Telefone, Copiar)',
            admin: 'Permitido',
            operator: 'Permitido',
            viewer: 'Permitido (somente leitura)'
          },
          {
            capability: 'Editar dados cadastrais e contatos pelo modal em Recebimento de Lotes',
            admin: 'Permitido',
            operator: 'Permitido',
            viewer: 'Bloqueado'
          },
          {
            capability: 'Cadastrar novos PACs e editar na aba Gerenciar PACs',
            admin: 'Permitido',
            operator: 'Permitido (acesso direto, sem senha)',
            viewer: 'Bloqueado'
          },
          {
            capability: 'Excluir cadastro de PAC',
            admin: 'Permitido (exclusivo)',
            operator: 'Bloqueado',
            viewer: 'Bloqueado'
          }
        ]
      }
    ]
  },
  {
    id: 'notifications',
    index: '03',
    title: 'Notificações, Regras, Perdão e Relatórios',
    shortTitle: 'Notificações e Relatórios',
    subtitle: 'Emissão de ofícios regulatórios, registro de defesas, regras configuráveis de disparo, perdão automático por prazo e relatórios do PAC.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'notificacoes', 'oficio', 'oficios', 'pdf', 'defesa', 'regras', 'perdao', 'perdoar', 'historico',
      'relatorio', 'excel', 'xlsx', 'impressao', 'atraso', 'nao-conformidade', '3 entregas', '10%', 'recebimento'
    ],
    shortcut: {
      label: 'Abrir Notificações',
      targetTab: 'notifications',
      allowedRoles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
      restrictedLabel: ''
    },
    topics: [
      {
        id: 'notif-regras-perdao',
        title: 'Regras de geração e perdão automático após X dias',
        summary: 'Os critérios que colocam um PAC na fila de pendências agora são ajustáveis em Configurações → Regras de Notificação, incluindo o perdão automático de irregularidades antigas.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['regras notificacao', 'configuravel', '3 entregas', 'atraso', 'nao-conformidade', 'perdao', 'perdoar', 'x dias', 'data recebimento'],
        rules: [
          {
            label: 'Gatilho por entregas em atraso',
            value: 'Padrão: 3 entregas',
            detail: 'Quantidade mínima configurável de lotes entregues fora do prazo dentro do período ativo para indicar notificação.'
          },
          {
            label: 'Gatilho por não-conformidade (NC)',
            value: 'Limiar configurável',
            detail: 'Percentual ou volume mínimo de placas não-conformes exigido para destacar o PAC na fila de pendentes.'
          },
          {
            label: 'Perdão automático (Atraso e NC)',
            value: 'Dias separados',
            detail: 'É possível definir prazos independentes em dias para perdoar atrasos e não-conformidades. A contagem parte sempre da data de recebimento do lote.'
          },
          {
            label: 'Destino dos erros perdoados',
            value: 'Histórico do PAC',
            detail: 'Irregularidades perdoadas saem da fila ativa de notificação, mas permanecem registradas no histórico do PAC para consulta e auditoria.'
          }
        ]
      },
      {
        id: 'notif-emissao-defesa',
        title: 'Emissão de ofícios e controle de defesas',
        summary: 'Gere documentos oficiais do IPEM-PR já preenchidos com CNPJ, razão social, enquadramentos legais, assinaturas e lista de desvios detectados.',
        roles: ['ADMIN', 'OPERADOR'],
        keywords: ['gerar oficio', 'processar', 'modelo', 'pdf', 'imprimir', 'defesa recebida', 'aguardando', 'retificada'],
        steps: [
          {
            title: 'Identifique o posto em PACs Pendentes',
            description: 'A aba Notificações destaca automaticamente os postos que atingiram as regras ativas de atraso ou não-conformidade.'
          },
          {
            title: 'Selecione o modelo de ofício',
            description: 'Clique em "Processar Ofício" e escolha o tipo de notificação configurado para carregar cabeçalho, texto base e enquadramento.'
          },
          {
            title: 'Revise e salve o documento oficial',
            description: 'Confira a prévia completa com lotes em atraso e placas irregulares, salve no histórico e gere a impressão/PDF.'
          },
          {
            title: 'Acompanhe prazos e registre defesas',
            description: 'Na listagem de notificações enviadas, altere a situação para "Defesa Recebida" para registrar o texto integral da contestação e utilize os filtros por situação, tipo ou busca no texto das defesas.'
          }
        ]
      },
      {
        id: 'notif-historico-relatorio',
        title: 'Histórico de erros perdoados e Relatório PDF/Excel do PAC',
        summary: 'Mesmo quando uma irregularidade sai da fila ativa por perdão automático, o histórico completo permanece disponível e exportável para auditoria.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['historico perdoado', 'relatorio pac', 'pdf', 'excel', 'xlsx', 'exportar', 'auditoria', 'imprimir'],
        steps: [
          {
            title: 'Consulte a seção de Histórico do PAC em Notificações',
            description: 'Visualize separadamente irregularidades ativas, ocorrências perdoadas (com indicação dos dias decorridos desde o recebimento) e notificações já emitidas.'
          },
          {
            title: 'Abra o Relatório Completo do PAC',
            description: 'Clique no botão de Relatório do PAC para conferir o resumo consolidado de lotes, atrasos ativos, atrasos perdoados, não-conformidades e ofícios.'
          },
          {
            title: 'Exporte em PDF/Impressão ou planilha Excel (.xlsx)',
            description: 'Escolha entre imprimir/salvar em PDF com layout oficial ou baixar a pasta Excel multiabas para análise detalhada.'
          }
        ]
      }
    ]
  },
  {
    id: 'stats',
    index: '04',
    title: 'Estatísticas e Desempenho',
    shortTitle: 'Estatísticas e Desempenho',
    subtitle: 'Indicadores de produtividade interna e diagnóstico completo de qualidade, pontualidade e risco regulatório de cada PAC.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'estatisticas', 'desempenho', 'kpis', 'sla', 'nivel de servico', 'score', 'conceito', 'a b c', 'lead time', 'raio-x', 'produtividade',
      'ponderacao', '3%', '27%', '70%', 'risco regulatorio', 'inatividade', 'grafico', 'evolucao mensal'
    ],
    shortcut: {
      label: 'Abrir Estatísticas',
      targetTab: 'stats',
      allowedRoles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
      restrictedLabel: ''
    },
    topics: [
      {
        id: 'stats-kpis-pac',
        title: 'Matriz de Desempenho e Raio-X por PAC',
        summary: 'Consolida desempenho técnico e pontualidade administrativa para priorizar fiscalizações e orientações preventivas.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['matriz', 'score', 'conceito', 'qualidade', 'lead time', 'raio-x', 'inatividade', '30 dias'],
        rules: [
          {
            label: 'Conceito de qualidade (Score A / B / C)',
            value: '0 a 100 pontos',
            detail: 'Combina índice de placas sem não-conformidade e pontualidade nas entregas dentro do limite de 17 dias.'
          },
          {
            label: 'Lead Time de entrega',
            value: '≤10d · 11–17d · >17d',
            detail: 'Classifica o tempo médio da data inicial ao recebimento entre prazo base, margem dos Correios e atraso efetivo.'
          },
          {
            label: 'Diagnóstico e Risco Regulatório',
            value: 'Principal NC + alerta',
            detail: 'Mostra a falha técnica mais recorrente do posto, taxa de lotes 100% limpos e aviso de inatividade acima de 30 dias sem envio.'
          }
        ]
      },
      {
        id: 'stats-equipe',
        title: 'Produtividade da equipe interna e evolução histórica',
        summary: 'Mede o esforço operacional ponderado por etapa do fluxo interno e acompanha a curva mensal de ensaios recebidos e concluídos.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['equipe', 'colaborador', 'ponderacao', 'recebidos', 'lidos', 'informados', 'mensal', 'curva'],
        rules: [
          {
            label: 'Etapa Recebido',
            value: 'Peso 3%',
            detail: 'Registro inicial de entrada do lote no sistema.'
          },
          {
            label: 'Etapa Lido',
            value: 'Peso 27%',
            detail: 'Leitura técnica e conferência preliminar dos ensaios.'
          },
          {
            label: 'Etapa Informado / Conferido',
            value: 'Peso 70%',
            detail: 'Validação final e conclusão formal do lote.'
          }
        ]
      }
    ]
  },
  {
    id: 'config',
    index: '05',
    title: 'Configurações, Cadastros e Regras',
    shortTitle: 'Configurações e Regras',
    subtitle: 'Tabelas mestras do sistema, regras de notificação, pesos de produtividade, ampliação de prazos em recessos, modelos de ofício e identidade visual.',
    roles: ['ADMIN', 'OPERADOR'],
    keywords: [
      'configuracoes', 'pacs', 'colaboradores', 'status', 'motivos', 'nao-conformidade', 'enquadramentos',
      'tipos notificacao', 'regras notificacao', 'pesos', 'produtividade', 'ponderacao', 'prazos', 'recessos',
      'importar', 'identidade visual', 'logotipo', 'assinaturas', 'senha', 'seguranca', 'backup', 'ordem alfabetica'
    ],
    shortcut: {
      label: 'Abrir Configurações',
      targetTab: 'config',
      allowedRoles: ['ADMIN', 'OPERADOR'],
      restrictedLabel: 'Tela disponível para Administradores (configuração completa) e Operadores (exclusivamente Gerenciar PACs).'
    },
    topics: [
      {
        id: 'config-operador-vs-admin',
        title: 'Acesso diferenciado: Administrador vs. Operador',
        summary: 'Enquanto Administradores gerenciam todas as abas protegidas por senha, Operadores têm acesso direto e simplificado apenas à gestão de PACs e contatos.',
        roles: ['ADMIN', 'OPERADOR'],
        keywords: ['senha', 'operador', 'administrador', 'gerenciar pacs', 'acesso direto'],
        note: 'Operadores entram diretamente em "Gerenciar PACs" pelo menu lateral sem precisar da senha administrativa, podendo buscar, cadastrar e editar dados e contatos de PACs. A exclusão de PACs e todas as demais abas de configuração permanecem restritas ao Administrador.'
      },
      {
        id: 'config-submodulos',
        title: 'Mapa dos submódulos administrativos',
        summary: 'Cada aba de Configurações controla um pilar operacional ou regulatório da plataforma.',
        roles: ['ADMIN'],
        keywords: ['enquadramento', 'motivos', 'busca', 'alfabetica', 'logotipo', 'assinatura', 'recesso', 'regras', 'pesos', 'produtividade', 'seguranca', 'backup'],
        rules: [
          {
            label: 'PACs',
            value: 'Cadastro + Contatos',
            detail: 'Busca por nome, razão social, CNPJ ou contato; edição completa pelo modal; exclusão restrita ao Administrador.'
          },
          {
            label: 'Colaboradores e Status',
            value: 'Listas de apoio',
            detail: 'Mantém os responsáveis pelo fluxo de lotes e os status operacionais exibidos nos formulários.'
          },
          {
            label: 'Motivos de NC e Enquadramentos',
            value: 'Ordem alfabética + busca',
            detail: 'Associa motivos técnicos de placas irregulares a artigos/portarias legais, com busca parcial e ordenação automática.'
          },
          {
            label: 'Tipos e Regras de Notificação',
            value: 'Modelos + gatilhos',
            detail: 'Personaliza modelos de ofício (inclusive com duplicação) e ajusta limites de atraso, NC e dias de perdão automático.'
          },
          {
            label: 'Pesos de Produtividade',
            value: 'Soma exata de 100%',
            detail: 'Define os percentuais de ponderação das etapas Recebidos, Lidos e Informados salvos na nuvem para toda a equipe (também acessível pelo atalho Ajustar Pesos em Estatísticas), com botão para restaurar o padrão 3% / 27% / 70%.'
          },
          {
            label: 'Prazos e Recessos',
            value: 'Calendário especial',
            detail: 'Cadastra feriados e recessos que ampliam a tolerância ou suspendem a contagem de atrasos no período.'
          },
          {
            label: 'Importar, Identidade Visual e Segurança/Backup',
            value: 'Planilha, Logo e Backup JSON',
            detail: 'Importação em lote, upload comprimido de brasão/assinaturas, senha das configurações e exportação/restauração de backup completo em JSON (exclusivo para Administrador).'
          }
        ]
      }
    ]
  },
  {
    id: 'users',
    index: '06',
    title: 'Usuários e Controle de Acessos',
    shortTitle: 'Usuários e Acessos',
    subtitle: 'Aprovação de novos logins Google, pré-aprovação de e-mails institucionais e matriz completa de permissões por perfil.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'usuarios', 'acessos', 'permissoes', 'admin', 'administrador', 'operador', 'visualizador',
      'aprovado', 'pendente', 'bloqueado', 'pre-aprovar', 'google', 'perfil', 'uid', 'rbac'
    ],
    shortcut: {
      label: 'Abrir Controle de Acessos',
      targetTab: 'users',
      allowedRoles: ['ADMIN'],
      restrictedLabel: 'Gestão de usuários disponível exclusivamente para contas com perfil Administrador.'
    },
    topics: [
      {
        id: 'users-matriz-perfis',
        title: 'Matriz de permissões por perfil de acesso',
        summary: 'Consulte rapidamente o que cada nível de permissão pode executar em todos os módulos do sistema.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['matriz', 'perfis', 'administrador', 'operador', 'visualizador', 'o que posso fazer'],
        permissions: [
          {
            capability: 'Visualizar Recebimento de Lotes, Estatísticas e Desempenho e Relatórios do PAC',
            admin: 'Sim',
            operator: 'Sim',
            viewer: 'Sim'
          },
          {
            capability: 'Consultar ficha e contatos do PAC em Recebimento de Lotes',
            admin: 'Sim',
            operator: 'Sim',
            viewer: 'Sim (somente leitura)'
          },
          {
            capability: 'Receber/editar lotes, registrar NCs e emitir notificações',
            admin: 'Sim',
            operator: 'Sim',
            viewer: 'Não'
          },
          {
            capability: 'Cadastrar e editar dados/contatos de PACs',
            admin: 'Sim',
            operator: 'Sim',
            viewer: 'Não'
          },
          {
            capability: 'Excluir lotes ou excluir cadastros de PACs',
            admin: 'Sim',
            operator: 'Não',
            viewer: 'Não'
          },
          {
            capability: 'Acessar Configurações completas e Gestão de Usuários',
            admin: 'Sim',
            operator: 'Não',
            viewer: 'Não'
          }
        ]
      },
      {
        id: 'users-aprovacao',
        title: 'Status de liberação e pré-aprovação de colaboradores',
        summary: 'Todo primeiro acesso via conta Google passa por controle explícito para impedir acessos não autorizados.',
        roles: ['ADMIN'],
        keywords: ['aprovado', 'pendente', 'bloqueado', 'pre-aprovar', 'email', 'ver perfil'],
        rules: [
          {
            label: 'Aprovado',
            value: 'Acesso ativo',
            detail: 'Colaborador navega imediatamente conforme o cargo atribuído (Administrador, Operador ou Visualizador).'
          },
          {
            label: 'Pendente',
            value: 'Aguardando revisão',
            detail: 'Primeiro login realizado via Google; o acesso fica retido até aprovação de um Administrador.'
          },
          {
            label: 'Bloqueado',
            value: 'Acesso revogado',
            detail: 'Impede a entrada no sistema e exibe tela informativa de restrição.'
          },
          {
            label: 'Pré-aprovação por e-mail',
            value: 'Liberação antecipada',
            detail: 'Cadastre o e-mail institucional e o perfil antes do primeiro login para liberar a conta automaticamente.'
          }
        ],
        steps: [
          {
            title: 'Localize o colaborador na aba Acessos',
            description: 'Use a busca por nome/e-mail ou filtre pelas sub-abas Todos, Pendentes, Aprovados e Bloqueados.'
          },
          {
            title: 'Ajuste status e cargo diretamente ou pelo Perfil',
            description: 'Altere o status e o cargo na própria linha ou clique em "Ver Perfil" para inspecionar e-mail, UID e salvar todas as mudanças juntas.'
          }
        ]
      }
    ]
  },
  {
    id: 'storage',
    index: '07',
    title: 'Modo Nuvem e Armazenamento Local',
    shortTitle: 'Nuvem vs. Modo Local',
    subtitle: 'Entenda como os dados são sincronizados na nuvem, como funciona o modo offline de contingência e as otimizações de carregamento.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'nuvem', 'cloud', 'firebase', 'firestore', 'local', 'offline', 'localstorage',
      'contingencia', 'cota', 'sincronizacao', 'demonstracao', 'backup'
    ],
    topics: [
      {
        id: 'storage-modos',
        title: 'Diferenças entre Modo Nuvem e Modo Local',
        summary: 'O sistema opera por padrão na nuvem para manter a equipe sincronizada e oferece um modo local offline para continuidade ou demonstração.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['nuvem', 'firestore', 'local', 'offline', 'sincrono', 'navegador'],
        rules: [
          {
            label: 'Modo Nuvem (Padrão)',
            value: 'Firebase Firestore',
            detail: 'Sincroniza lotes, cadastros e contatos de PACs, notificações, regras e usuários entre toda a equipe em tempo real.'
          },
          {
            label: 'Modo Local Offline',
            value: 'Armazenamento local',
            detail: 'Salva os dados no navegador atual para testes, demonstrações ou contingência temporária caso haja indisponibilidade de rede ou cota.'
          },
          {
            label: 'Carregamento otimizado sob demanda',
            value: 'Baixo consumo de cota',
            detail: 'Módulos pesados como histórico completo de não-conformidades e notificações são carregados somente quando acessados, reduzindo leituras desnecessárias.'
          }
        ]
      },
      {
        id: 'storage-recuperacao',
        title: 'Orientação em caso de erro de conexão ou limite de cota',
        summary: 'Se uma falha de conexão ou limite diário ocorrer, o sistema informa o ocorrido sem travar a interface.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['erro', 'cota', 'limite', 'recuperacao', 'contingencia', 'alerta'],
        note: 'Em cenários de indisponibilidade temporária do banco em nuvem, o aviso de contingência orienta a alternância para o Modo Local para não interromper consultas ou simulações. Assim que a conexão normalizar, retorne ao Modo Nuvem para manter os registros compartilhados com a equipe.'
      }
    ]
  },
  {
    id: 'reading',
    index: '08',
    title: 'Leitura de Disco / Fita (Cronotacógrafo)',
    shortTitle: 'Leitura Disco / Fita',
    subtitle: 'Ensaio metrológico em tela única com câmera USB/microscópio integrada, captura em JPG na resolução nativa e apuração em tempo real de Disco, Fita e Deslocamentos.',
    roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
    keywords: [
      'leitura', 'disco', 'fita', 'cronotacografo', 'micrometro', 'camera', 'microscopio', 'usb', 'jpg',
      'deslocamento', 'base', 'topo', '125', '140', '180', 'frequencia', 'pulsos', 'registro irregular', 'metrologia'
    ],
    shortcut: {
      label: 'Abrir Leitura de Disco / Fita',
      targetTab: 'reading',
      allowedRoles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
      restrictedLabel: ''
    },
    topics: [
      {
        id: 'reading-camera',
        title: 'Câmera de leitura e captura em JPG',
        summary: 'Visualize o disco diagrama ou fita ao vivo sem cortes nas bordas e salve evidências fotográficas em resolução nativa.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['camera', 'microscopio', 'usb', 'dispositivo', 'salvar jpg', 'foto', 'captura'],
        steps: [
          {
            title: 'Selecionar a câmera ou microscópio USB',
            description: 'Use o seletor no topo do quadro da câmera para escolher entre os dispositivos de vídeo conectados ao computador.'
          },
          {
            title: 'Ativar a visualização ao vivo',
            description: 'Clique em "Ativar Câmera" (ou "Ligar"). O visor mantém a imagem inteira visível sem cortar bordas do disco ou da fita.'
          },
          {
            title: 'Capturar imagem limpa em 1 clique',
            description: 'Com a câmera ativa, clique em "Salvar JPG" para baixar imediatamente o quadro em resolução nativa com data e hora no nome do arquivo.'
          }
        ]
      },
      {
        id: 'reading-calculos',
        title: 'Detecção automática de Disco/Fita e análise de deslocamentos',
        summary: 'O sistema alterna automaticamente entre modo Disco e modo Fita conforme o valor do micrômetro e prioriza a reprovação por deslocamento de disco quando acima de 4,00 km.',
        roles: ['ADMIN', 'OPERADOR', 'VISUALIZADOR'],
        keywords: ['micrometro', 'disco', 'fita', '125', '140', '180', 'deslocamento', 'base', 'topo', 'registro irregular'],
        rules: [
          {
            label: 'Modo Disco',
            value: '1 a 6.000',
            detail: 'Exibe simultaneamente os resultados para Disco 125 km/h (destacado no topo), 140 km/h e 180 km/h com selo APROVADO ou REPROVADO.'
          },
          {
            label: 'Modo Fita',
            value: 'Acima de 6.000',
            detail: 'Habilita o campo Frequência / Pulsos de Teste Fita e exibe o resultado consolidado da fita (considerando Base quando Des. Fita estiver marcado).'
          },
          {
            label: 'Deslocamento de Disco (Base ou Topo)',
            value: 'Limite de 4,00 km',
            detail: 'Pode ser conferido mesmo antes do micrômetro. Se o erro superar 4,00 km, exibe reprovação prioritária com orientação para lançamento no portal.'
          }
        ]
      }
    ]
  }
];
