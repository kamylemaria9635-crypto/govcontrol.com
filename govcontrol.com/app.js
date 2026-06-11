const API_URL = 'https://govcontrol.onrender.com'; // 
/* ============================================================
   GovControl — app.js
   Toda a lógica de navegação, validação e trilha de auditoria
   ============================================================ */

'use strict';

// ─── Estado global ────────────────────────────────────────────
const Estado = {
  servidor: null,       // { nome, cargo, municipio }
  etapaAtual: 1,
  formDados: {},        // dados do formulário Bloco A
  trilha: [],           // registros de auditoria
  historico: [],        // últimos processos verificados
  alertas: {
    contratos: [
      { num: 'CT-001/2025', objeto: 'Fornecimento de material de escritório', vencimento: diasAFrente(22) },
      { num: 'CT-002/2025', objeto: 'Serviços de limpeza e conservação', vencimento: diasAFrente(8) },
      { num: 'CT-003/2024', objeto: 'Locação de veículos', vencimento: diasAFrente(45) },
    ],
    convenios: [
      { num: 'CV-010/2024', objeto: 'Pavimentação de vias urbanas', vencimento: diasAFrente(15) },
      { num: 'CV-015/2025', objeto: 'Reforma de unidade de saúde', vencimento: diasAFrente(60) },
    ],
    arps: [
      { num: 'ARP-005/2025', objeto: 'Registro de preços para combustíveis', vencimento: diasAFrente(5) },
      { num: 'ARP-008/2025', objeto: 'Materiais de construção', vencimento: diasAFrente(90) },
    ],
  },
};

// Limites legais — Lei 14.133/2021
const LIMITE_DISPENSA = 57200;    // R$ 57.200 (obras: outros)
const LIMITE_COMPRAS  = 57200;

// ─── Utilitários ──────────────────────────────────────────────
function diasAFrente(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().split('T')[0];
}

function diasRestantes(dataStr) {
  const hoje = new Date();
  hoje.setHours(0,0,0,0);
  const alvo = new Date(dataStr + 'T00:00:00');
  return Math.ceil((alvo - hoje) / 86400000);
}

function formatarData(dataStr) {
  if (!dataStr) return '—';
  const [y, m, d] = dataStr.split('-');
  return `${d}/${m}/${y}`;
}

function formatarMoeda(valor) {
  return parseFloat(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function agora() {
  return new Date().toLocaleString('pt-BR', {
    day:'2-digit', month:'2-digit', year:'numeric',
    hour:'2-digit', minute:'2-digit', second:'2-digit'
  });
}

function mostrarTela(id) {
  document.querySelectorAll('.tela').forEach(t => t.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

function formatarCNPJ(v) {
  return v.replace(/\D/g,'')
    .replace(/^(\d{2})(\d)/,'$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/,'$1.$2.$3')
    .replace(/\.(\d{3})(\d)/,'.$1/$2')
    .replace(/(\d{4})(\d)/,'$1-$2')
    .slice(0,18);
}

// ─── TELA 1 — Login ───────────────────────────────────────────
document.getElementById('btn-entrar').addEventListener('click', () => {
  const nome      = document.getElementById('inp-nome').value.trim();
  const cargo     = document.getElementById('inp-cargo').value;
  const municipio = document.getElementById('inp-municipio').value;
  const erro      = document.getElementById('login-erro');

  if (!nome || !cargo || !municipio) {
    erro.classList.remove('hidden');
    return;
  }
  erro.classList.add('hidden');

  Estado.servidor = { nome, cargo, municipio };

  registrarTrilha({
    processo: '—',
    regra: 'LOGIN',
    resultado: 'verde',
    mensagem: `Acesso ao sistema registrado.`,
    usuario: nome,
  });

  popularPainel();
  mostrarTela('tela-painel');
});

// ─── TELA 2 — Painel ──────────────────────────────────────────
function popularPainel() {
  const { nome, municipio } = Estado.servidor;
  document.getElementById('cab-nome').textContent = nome;
  document.getElementById('cab-municipio').textContent = municipio;
  document.getElementById('painel-nome-destaque').textContent = nome.split(' ')[0];
  document.getElementById('painel-data').textContent = new Date().toLocaleDateString('pt-BR', {
    weekday:'long', day:'numeric', month:'long', year:'numeric'
  });

  atualizarHistoricoUI();
  atualizarBadgeAlertas();
}

document.getElementById('btn-sair').addEventListener('click', () => {
  Estado.servidor = null;
  Estado.formDados = {};
  mostrarTela('tela-login');
});

document.getElementById('btn-nova-verificacao').addEventListener('click', () => {
  iniciarFormulario();
  mostrarTela('tela-formulario');
});

document.getElementById('btn-alertas').addEventListener('click', () => {
  renderizarAlertas();
  mostrarTela('tela-alertas');
});

document.getElementById('btn-trilha').addEventListener('click', () => {
  renderizarTrilha();
  mostrarTela('tela-trilha');
});

document.getElementById('btn-ver-historico').addEventListener('click', () => {
  renderizarTrilha();
  mostrarTela('tela-trilha');
});

function atualizarBadgeAlertas() {
  const total =
    Estado.alertas.contratos.filter(a => diasRestantes(a.vencimento) <= 60).length +
    Estado.alertas.convenios.filter(a => diasRestantes(a.vencimento) <= 60).length +
    Estado.alertas.arps.filter(a => diasRestantes(a.vencimento) <= 60).length;
  document.getElementById('badge-alertas').textContent = `${total} alerta${total !== 1 ? 's' : ''}`;
}

function atualizarHistoricoUI() {
  const lista = document.getElementById('historico-lista');
  if (Estado.historico.length === 0) {
    lista.innerHTML = '<p class="vazio">Nenhum processo verificado ainda.</p>';
    return;
  }
  lista.innerHTML = Estado.historico.slice(0,5).map(h => `
    <div class="historico-item">
      <span class="dot ${h.resultado}"></span>
      <span class="historico-proc">${h.processo}</span>
      <span class="historico-data">${h.timestamp}</span>
    </div>
  `).join('');
}

// ─── TELA 3 — Formulário ──────────────────────────────────────
function iniciarFormulario() {
  Estado.etapaAtual = 1;
  Estado.formDados = {};
  // Limpa campos
  ['f-processo','f-valor','f-cnpj','f-descricao'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  ['f-natureza','f-fracionamento','f-art74'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.querySelectorAll('input[type="radio"]').forEach(r => r.checked = false);
  ['aviso-limite','aviso-validade','erro-etapa-1','erro-etapa-2','erro-etapa-3'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });
  document.getElementById('bloco-inexigibilidade').classList.add('hidden');
  document.getElementById('link-ceis').classList.add('hidden');
  irParaEtapa(1);
}

document.getElementById('btn-cancelar-form').addEventListener('click', () => {
  popularPainel();
  mostrarTela('tela-painel');
});

function irParaEtapa(n) {
  document.querySelectorAll('.etapa').forEach(e => e.classList.remove('active'));
  document.getElementById(`etapa-${n}`).classList.add('active');

  document.querySelectorAll('.step').forEach(s => {
    const num = parseInt(s.dataset.step);
    s.classList.remove('active','concluido');
    if (num === n) s.classList.add('active');
    else if (num < n) s.classList.add('concluido');
  });
  Estado.etapaAtual = n;
  window.scrollTo(0,0);
}

// Etapa 1 — Abertura
document.getElementById('btn-etapa1-proximo').addEventListener('click', () => {
  const processo = document.getElementById('f-processo').value.trim();
  const tipo = document.querySelector('input[name="tipo-contratacao"]:checked')?.value;
  const natureza = document.getElementById('f-natureza').value;
  const descricao = document.getElementById('f-descricao').value.trim();
  const erro = document.getElementById('erro-etapa-1');

  if (!processo) {
    erro.textContent = '⛔ Bloqueio: o número do processo é obrigatório.';
    erro.classList.remove('hidden'); return;
  }
  if (!tipo || !natureza || !descricao) {
    erro.textContent = 'Preencha todos os campos obrigatórios.';
    erro.classList.remove('hidden'); return;
  }
  erro.classList.add('hidden');
  Estado.formDados = { ...Estado.formDados, processo, tipo, natureza, descricao };

  // Mostrar/ocultar campo Art. 74
  const blocoInex = document.getElementById('bloco-inexigibilidade');
  if (tipo === 'inexigibilidade') blocoInex.classList.remove('hidden');
  else blocoInex.classList.add('hidden');

  irParaEtapa(2);
});

// Etapa 2 — Valores
document.getElementById('f-cnpj').addEventListener('input', function() {
  this.value = formatarCNPJ(this.value);
  const cnpjLimpo = this.value.replace(/\D/g,'');
  const linkCeis = document.getElementById('link-ceis');
  if (cnpjLimpo.length === 14) {
    linkCeis.href = `https://www.portaltransparencia.gov.br/sancoes/ceis?cpfCnpj=${cnpjLimpo}`;
    linkCeis.classList.remove('hidden');
  } else {
    linkCeis.classList.add('hidden');
  }
});

document.getElementById('f-valor').addEventListener('input', function() {
  const raw = this.value.replace(/\D/g,'');
  const num = parseFloat(raw) / 100;
  this.value = isNaN(num) ? '' : num.toLocaleString('pt-BR',{minimumFractionDigits:2});

  const avisoLimite = document.getElementById('aviso-limite');
  const tipo = Estado.formDados.tipo;
  if (!isNaN(num) && tipo === 'dispensa' && num > LIMITE_DISPENSA) {
    avisoLimite.textContent = `⛔ Bloqueio: valor R$ ${num.toLocaleString('pt-BR',{minimumFractionDigits:2})} supera o limite de dispensa (R$ ${LIMITE_DISPENSA.toLocaleString('pt-BR',{minimumFractionDigits:2})}).`;
    avisoLimite.className = 'aviso-msg bloqueio';
    avisoLimite.classList.remove('hidden');
  } else {
    avisoLimite.classList.add('hidden');
  }
});

document.getElementById('f-data-pesquisa').addEventListener('change', function() {
  if (!this.value) return;
  const data = new Date(this.value + 'T00:00:00');
  const validade = new Date(data);
  validade.setMonth(validade.getMonth() + 6);
  const dias = diasRestantes(validade.toISOString().split('T')[0]);
  const aviso = document.getElementById('aviso-validade');
  if (dias < 0) {
    aviso.textContent = `⚠ Pesquisa de preços vencida desde ${formatarData(validade.toISOString().split('T')[0])}.`;
    aviso.className = 'aviso-msg bloqueio';
    aviso.classList.remove('hidden');
  } else {
    aviso.textContent = `Validade da pesquisa: até ${formatarData(validade.toISOString().split('T')[0])} (${dias} dias restantes).`;
    aviso.className = 'aviso-msg alerta';
    aviso.classList.remove('hidden');
  }
});

document.getElementById('btn-etapa2-anterior').addEventListener('click', () => irParaEtapa(1));

document.getElementById('btn-etapa2-proximo').addEventListener('click', () => {
  const valorStr = document.getElementById('f-valor').value.replace(/\./g,'').replace(',','.');
  const valor = parseFloat(valorStr) || 0;
  const dataPesquisa = document.getElementById('f-data-pesquisa').value;
  const cnpj = document.getElementById('f-cnpj').value.replace(/\D/g,'');
  const fracionamento = document.getElementById('f-fracionamento').value;
  const erro = document.getElementById('erro-etapa-2');
  const tipo = Estado.formDados.tipo;

  if (!valor || !dataPesquisa || cnpj.length !== 14) {
    erro.textContent = 'Preencha todos os campos obrigatórios corretamente.';
    erro.classList.remove('hidden'); return;
  }
  if (tipo === 'dispensa' && valor > LIMITE_DISPENSA) {
    erro.textContent = '⛔ Bloqueio: valor acima do limite legal. Corrija antes de prosseguir.';
    erro.classList.remove('hidden'); return;
  }
  // Validade da pesquisa
  const dataValidade = new Date(dataPesquisa + 'T00:00:00');
  dataValidade.setMonth(dataValidade.getMonth() + 6);
  if (diasRestantes(dataValidade.toISOString().split('T')[0]) < 0) {
    erro.textContent = '⛔ Bloqueio: pesquisa de preços vencida. Atualize antes de prosseguir.';
    erro.classList.remove('hidden'); return;
  }
  erro.classList.add('hidden');
  Estado.formDados = { ...Estado.formDados, valor, dataPesquisa, cnpj, fracionamento };
  irParaEtapa(3);
});

// Etapa 3 — Documentos
document.getElementById('btn-etapa3-anterior').addEventListener('click', () => irParaEtapa(2));

document.getElementById('btn-etapa3-verificar').addEventListener('click', () => {
  const dfd = document.querySelector('input[name="dfd"]:checked')?.value;
  const art74 = document.getElementById('f-art74').value;
  const empenho = document.querySelector('input[name="empenho"]:checked')?.value;
  const erro = document.getElementById('erro-etapa-3');
  const tipo = Estado.formDados.tipo;

  if (!dfd) {
    erro.textContent = 'Informe se o DFD foi juntado.';
    erro.classList.remove('hidden'); return;
  }
  if (dfd === 'nao') {
    erro.textContent = '⛔ Bloqueio: o DFD é obrigatório. Junte o documento antes de prosseguir.';
    erro.classList.remove('hidden'); return;
  }
  if (tipo === 'inexigibilidade' && !art74) {
    erro.textContent = '⛔ Bloqueio: selecione o enquadramento no Art. 74 para inexigibilidade.';
    erro.classList.remove('hidden'); return;
  }
  if (!empenho) {
    erro.textContent = 'Informe se o empenho foi emitido.';
    erro.classList.remove('hidden'); return;
  }
  erro.classList.add('hidden');
  Estado.formDados = { ...Estado.formDados, dfd, art74, empenho };
  calcularResultado();
  irParaEtapa(4);
});

// ─── Cálculo de Resultado ─────────────────────────────────────
function calcularResultado() {
  const d = Estado.formDados;
  const regras = [];
  let cor = 'verde';

  // A-01: Número de processo
  regras.push({
    codigo: 'A-01',
    resultado: d.processo ? 'verde' : 'vermelho',
    descricao: d.processo ? 'Número do processo informado.' : 'Número do processo ausente.',
    legal: 'Art. 72, caput, Lei 14.133/2021',
  });

  // A-02: Tipo de contratação
  regras.push({
    codigo: 'A-02',
    resultado: 'verde',
    descricao: `Tipo definido: ${d.tipo === 'dispensa' ? 'Dispensa de Licitação' : 'Inexigibilidade'}.`,
    legal: d.tipo === 'dispensa' ? 'Art. 75, Lei 14.133/2021' : 'Art. 74, Lei 14.133/2021',
  });

  // A-03: Valor x limite
  const limiteOk = !(d.tipo === 'dispensa' && d.valor > LIMITE_DISPENSA);
  regras.push({
    codigo: 'A-03',
    resultado: limiteOk ? 'verde' : 'vermelho',
    descricao: limiteOk
      ? `Valor ${formatarMoeda(d.valor)} dentro do limite legal.`
      : `Valor ${formatarMoeda(d.valor)} supera o limite de ${formatarMoeda(LIMITE_DISPENSA)}.`,
    legal: 'Art. 75, I e II, Lei 14.133/2021',
  });
  if (!limiteOk) cor = 'vermelho';

  // A-04: Validade da pesquisa de preços
  const dataVal = new Date(d.dataPesquisa + 'T00:00:00');
  dataVal.setMonth(dataVal.getMonth() + 6);
  const validadeOk = diasRestantes(dataVal.toISOString().split('T')[0]) >= 0;
  regras.push({
    codigo: 'A-04',
    resultado: validadeOk ? 'verde' : 'vermelho',
    descricao: validadeOk
      ? `Pesquisa de preços válida até ${formatarData(dataVal.toISOString().split('T')[0])}.`
      : `Pesquisa de preços vencida (${formatarData(dataVal.toISOString().split('T')[0])}).`,
    legal: 'Art. 23, §2º, Lei 14.133/2021',
  });
  if (!validadeOk && cor !== 'vermelho') cor = 'vermelho';

  // A-05: CNPJ e restrições
  regras.push({
    codigo: 'A-05',
    resultado: 'amarelo',
    descricao: `CNPJ ${d.cnpj} — verifique manualmente no CEIS/CNEP.`,
    legal: 'Art. 9º e 14, Lei 14.133/2021',
  });
  if (cor === 'verde') cor = 'amarelo';

  // A-06: DFD
  regras.push({
    codigo: 'A-06',
    resultado: d.dfd === 'sim' ? 'verde' : 'vermelho',
    descricao: d.dfd === 'sim' ? 'DFD juntado ao processo.' : 'DFD ausente no processo.',
    legal: 'Art. 12, §1º, Lei 14.133/2021',
  });
  if (d.dfd !== 'sim' && cor !== 'vermelho') cor = 'vermelho';

  // A-07: Art. 74 (inexigibilidade) ou fracionamento (dispensa)
  if (d.tipo === 'inexigibilidade') {
    regras.push({
      codigo: 'A-07',
      resultado: d.art74 ? 'verde' : 'vermelho',
      descricao: d.art74
        ? `Enquadramento: Art. 74, Inciso ${d.art74}, Lei 14.133/2021.`
        : 'Enquadramento no Art. 74 não selecionado.',
      legal: 'Art. 74, Lei 14.133/2021',
    });
    if (!d.art74 && cor !== 'vermelho') cor = 'vermelho';
  } else {
    const fracOk = d.fracionamento === 'nao';
    regras.push({
      codigo: 'A-07',
      resultado: fracOk ? 'verde' : 'amarelo',
      descricao: fracOk
        ? 'Sem indício de fracionamento identificado.'
        : 'Verificar possível fracionamento de despesa.',
      legal: 'Art. 8º, §1º, Lei 14.133/2021',
    });
    if (!fracOk && cor === 'verde') cor = 'amarelo';
  }

  // Renderiza resultado
  renderizarResultado(regras, cor);

  // Registra na trilha
  const ts = agora();
  regras.forEach(r => {
    registrarTrilha({
      processo: d.processo,
      regra: r.codigo,
      resultado: r.resultado,
      mensagem: r.descricao,
      usuario: Estado.servidor.nome,
    });
  });

  // Histórico
  Estado.historico.unshift({ processo: d.processo, resultado: cor, timestamp: ts.split(' ')[0] });
  atualizarHistoricoUI();
}

function renderizarResultado(regras, cor) {
  const msgs = {
    verde: { emoji: '✅', titulo: 'Verificação Aprovada', msg: 'Todas as regras verificadas estão em conformidade. O processo pode prosseguir.' },
    amarelo: { emoji: '⚠️', titulo: 'Verificação com Alertas', msg: 'Há pontos que requerem atenção antes do prosseguimento. Verifique os itens sinalizados.' },
    vermelho: { emoji: '🚫', titulo: 'Verificação Bloqueada', msg: 'Foram encontradas não-conformidades críticas. O processo não pode prosseguir até regularização.' },
  };
  const m = msgs[cor];

  document.getElementById('resultado-veredito').className = `veredito-card ${cor}`;
  document.getElementById('resultado-veredito').innerHTML = `
    <div class="veredito-emoji">${m.emoji}</div>
    <div class="veredito-titulo ${cor}">${m.titulo}</div>
    <div class="veredito-msg">${m.msg}</div>
  `;

  const icons = { verde: '✔', amarelo: '⚠', vermelho: '✖' };
  document.getElementById('resultado-regras').innerHTML = regras.map(r => `
    <div class="regra-item ${r.resultado}">
      <span class="regra-icone">${icons[r.resultado]}</span>
      <span class="regra-codigo">${r.codigo}</span>
      <div class="regra-descricao">
        <div class="regra-desc-texto">${r.descricao}</div>
        <div class="regra-legal">${r.legal}</div>
      </div>
    </div>
  `).join('');

  const bloqueios = regras.filter(r => r.resultado === 'vermelho');
  const divAcoes = document.getElementById('resultado-acoes-bloqueio');
  if (bloqueios.length > 0) {
    divAcoes.innerHTML = '<h4 style="margin-bottom:10px;color:var(--vermelho);font-size:14px;">Ações necessárias para regularização:</h4>' +
      bloqueios.map(b => `
        <div class="acao-bloqueio-item">
          <strong>${b.codigo} — Bloqueio</strong>
          ${orientacaoBloqueio(b.codigo)}
        </div>
      `).join('');
  } else {
    divAcoes.innerHTML = '';
  }

  document.getElementById('resultado-ts').textContent =
    `Verificação realizada em ${agora()} por ${Estado.servidor.nome} — ${Estado.servidor.municipio}`;
}

function orientacaoBloqueio(codigo) {
  const map = {
    'A-01': 'Informe o número do processo administrativo antes de prosseguir.',
    'A-03': 'O valor estimado supera o limite legal de dispensa. Utilize licitação formal ou fracionamento não pode ser aplicado.',
    'A-04': 'Realize nova pesquisa de preços — a anterior está com validade expirada (>6 meses).',
    'A-06': 'Junte o Documento de Formalização da Demanda (DFD) ao processo antes de continuar.',
    'A-07': 'Selecione o enquadramento legal correto no Art. 74 da Lei 14.133/2021.',
  };
  return map[codigo] || 'Regularize o item identificado antes de prosseguir com o processo.';
}

// Botões da etapa 4
document.getElementById('btn-nova-analise').addEventListener('click', () => {
  iniciarFormulario();
});
document.getElementById('btn-ver-trilha-resultado').addEventListener('click', () => {
  renderizarTrilha();
  mostrarTela('tela-trilha');
});

// ─── TELA 5 — Trilha de auditoria ────────────────────────────
function registrarTrilha(entry) {
  Estado.trilha.unshift({
    timestamp: agora(),
    processo: entry.processo,
    regra: entry.regra,
    resultado: entry.resultado,
    mensagem: entry.mensagem,
    usuario: entry.usuario,
  });
  function registrarTrilha(entry) {
  Estado.trilha.unshift({
    timestamp: agora(),
    ...entry
  });

  // Salva no servidor Python
  fetch(`${API_URL}/api/trilha`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...entry, usuario: Estado.servidor?.nome || entry.usuario })
  }).catch(e => console.warn('API indisponível, salvando local:', e));

  try { localStorage.setItem('govcontrol_trilha', JSON.stringify(Estado.trilha)); } catch(e) {}
}
}

// Carrega trilha do localStorage se disponível
(function carregarTrilha() {
  try {
    const salva = localStorage.getItem('govcontrol_trilha');
    if (salva) Estado.trilha = JSON.parse(salva);
  } catch(e) {}
})();

function renderizarTrilha(filtroProcesso = '', filtroResultado = 'todos') {
  const registros = Estado.trilha.filter(r => {
    const matchProcesso = !filtroProcesso || r.processo.toLowerCase().includes(filtroProcesso.toLowerCase());
    const matchResultado = filtroResultado === 'todos' || r.resultado === filtroResultado;
    return matchProcesso && matchResultado;
  });

  const tbody = document.getElementById('trilha-tbody');
  if (registros.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="tabela-vazia">Nenhum registro encontrado.</td></tr>';
    return;
  }
  tbody.innerHTML = registros.map(r => `
    <tr>
      <td style="white-space:nowrap;font-size:12px;color:var(--text-sec)">${r.timestamp}</td>
      <td style="font-weight:600">${r.processo}</td>
      <td style="font-family:monospace;font-size:12px">${r.regra}</td>
      <td><span class="badge-res ${r.resultado}">${r.resultado.toUpperCase()}</span></td>
      <td style="color:var(--text-sec);font-size:13px">${r.mensagem}</td>
      <td style="font-size:13px">${r.usuario}</td>
    </tr>
  `).join('');
}

document.getElementById('btn-voltar-trilha').addEventListener('click', () => {
  popularPainel();
  mostrarTela('tela-painel');
});

// Filtros da trilha
document.getElementById('filtro-processo').addEventListener('input', function() {
  const ativo = document.querySelector('.btn-filtro.active')?.dataset.filtro || 'todos';
  renderizarTrilha(this.value, ativo);
});

document.querySelectorAll('.btn-filtro').forEach(btn => {
  btn.addEventListener('click', function() {
    document.querySelectorAll('.btn-filtro').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    const processo = document.getElementById('filtro-processo').value;
    renderizarTrilha(processo, this.dataset.filtro);
  });
});

// Exportar CSV
document.getElementById('btn-exportar-csv').addEventListener('click', () => {
  const cabecalho = ['Timestamp','Processo','Regra','Resultado','Mensagem','Usuário'];
  const linhas = Estado.trilha.map(r =>
    [r.timestamp, r.processo, r.regra, r.resultado, `"${r.mensagem}"`, r.usuario].join(';')
  );
  const csv = [cabecalho.join(';'), ...linhas].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `govcontrol_trilha_${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

// ─── TELA 6 — Alertas ────────────────────────────────────────
document.getElementById('btn-voltar-alertas').addEventListener('click', () => {
  popularPainel();
  mostrarTela('tela-painel');
});

document.querySelectorAll('.aba').forEach(btn => {
  btn.addEventListener('click', function() {
    document.querySelectorAll('.aba').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.painel-aba').forEach(p => p.classList.remove('active'));
    this.classList.add('active');
    document.getElementById(`painel-${this.dataset.aba}`).classList.add('active');
  });
});

function statusAlerta(dias) {
  if (dias <= 30) return 'critico';
  if (dias <= 60) return 'urgente';
  return 'informativo';
}

function acaoSugerida(tipo, dias) {
  if (dias <= 0) return 'Instrumento vencido — providenciar imediatamente.';
  if (tipo === 'critico') return 'Iniciar processo de prorrogação/renovação urgente.';
  if (tipo === 'urgente') return 'Planejar renovação nos próximos dias.';
  return 'Monitorar regularmente.';
}

function renderizarAlertas() {
  ['contratos','convenios','arps'].forEach(tipo => {
    const lista = Estado.alertas[tipo]
      .map(a => ({ ...a, dias: diasRestantes(a.vencimento) }))
      .sort((a,b) => a.dias - b.dias);

    const el = document.getElementById(`lista-${tipo}`);
    if (lista.length === 0) {
      el.innerHTML = '<p class="vazio" style="padding:20px">Nenhum registro cadastrado.</p>';
      return;
    }
    el.innerHTML = lista.map(a => {
      const status = statusAlerta(a.dias);
      return `
        <div class="alerta-card ${status}">
          <div style="display:flex;flex-direction:column;align-items:center;min-width:64px">
            <div class="alerta-dias ${status}">${a.dias}</div>
            <div class="alerta-dias-label">dias</div>
          </div>
          <div class="alerta-info">
            <div class="alerta-num">${a.num}</div>
            <div class="alerta-objeto">${a.objeto}</div>
            <div class="alerta-vencimento">Vencimento: ${formatarData(a.vencimento)}</div>
            <div style="font-size:12px;color:var(--text-sec);margin-top:4px">${acaoSugerida(status, a.dias)}</div>
          </div>
          <span class="alerta-badge ${status}">${status}</span>
        </div>
      `;
    }).join('');
  });
}