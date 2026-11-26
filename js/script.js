/* TaxCalc — INSS progressivo e IRRF 2026 (tabela mensal + redução da Lei 15.270/2025) */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const banco = {
  ler(k, padrao) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? padrao; } catch { return padrao; } },
  salvar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } }
};
const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const lerNum = (t) => { const s = String(t).trim().replace(/[^\d,.-]/g, ''); if (!s) return 0; const v = s.includes(',') ? parseFloat(s.replace(/\./g, '').replace(',', '.')) : (/^\d{1,3}(\.\d{3})+$/.test(s) ? parseFloat(s.replace(/\./g, '')) : parseFloat(s)); return Number.isFinite(v) ? Math.max(0, v) : 0; };
const r2 = (v) => Math.round(v * 100 + 1e-6) / 100; // evita 121,57499… virar 121,57

/* ---------- Tabelas 2026 ---------- */
// INSS: Portaria Interministerial MPS/MF nº 13, de 9/1/2026
const INSS = [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]];
// IRRF mensal (vigente desde maio/2025 e mantida em 2026)
const IR = [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]];
const DEP = 189.59, SIMPLIFICADO = 607.20;

function calcInss(sal) {
  let ant = 0; const faixas = [];
  for (const [lim, aliq] of INSS) {
    const base = Math.max(0, Math.min(sal, lim) - ant);
    faixas.push({ de: ant, ate: lim, aliq, base, valor: base * aliq });
    ant = lim;
  }
  return { total: r2(faixas.reduce((s, f) => s + f.valor, 0)), faixas, teto: sal > INSS.at(-1)[0] };
}
function irTabela(base) {
  const f = IR.find(([lim]) => base <= lim);
  return { imposto: Math.max(0, r2(base * f[1] - f[2])), aliq: f[1], ded: f[2] };
}
// redução de 2026: sobre o rendimento tributável bruto, limitada ao imposto
function reducao(rend, imposto) {
  if (rend <= 5000) return Math.min(imposto, 312.89);
  if (rend <= 7350) return Math.min(imposto, Math.max(0, r2(978.62 - 0.133145 * rend)));
  return 0;
}
function calcular(e) {
  const inss = calcInss(e.bruto);
  // deduções legais × desconto simplificado: usa o que for melhor
  const legais = inss.total + e.dep * DEP + e.pensao;
  const usaSimpl = SIMPLIFICADO > legais;
  const deducao = usaSimpl ? SIMPLIFICADO : legais;
  const base = Math.max(0, r2(e.bruto - deducao));
  const t = irTabela(base);
  const red = r2(reducao(e.bruto, t.imposto));
  const irrf = r2(t.imposto - red);
  const vt = e.vt ? r2(e.bruto * 0.06) : 0;
  const liquido = r2(e.bruto - inss.total - irrf - e.pensao - e.outros - vt);
  return { ...e, inss, legais, usaSimpl, deducao, base, t, red, irrf, vt, liquido };
}

/* ---------- Tela ---------- */
let dep = 0;
function entradas() { return { bruto: lerNum($('#bruto').value), dep, pensao: lerNum($('#pensao').value), outros: lerNum($('#outros').value), vt: $('#vt').checked }; }
function render() {
  const e = entradas();
  banco.salvar('tc_form', { bruto: $('#bruto').value, dep, pensao: $('#pensao').value, outros: $('#outros').value, vt: e.vt });
  const r = calcular(e);
  $('#r-liq').textContent = brl(r.liquido);
  $('#r-pct').textContent = e.bruto ? `${num((r.liquido / e.bruto) * 100, 1)}% do bruto · descontos de ${brl(e.bruto - r.liquido)}` : '';
  const partes = [['INSS', r.inss.total, '--inss'], ['Imposto de Renda', r.irrf, '--ir'], ['Pensão', e.pensao, '--pensao'], ['Vale-transporte', r.vt, '--vt'], ['Outros', e.outros, '--outros'], ['Líquido', Math.max(0, r.liquido), '--verde']].filter(([, v]) => v > 0);
  $('#barra').innerHTML = partes.map(([, v, c]) => `<i style="flex-basis:${(v / Math.max(e.bruto, 1)) * 100}%;background:var(${c})"></i>`).join('');
  $('#leg').innerHTML = partes.map(([n, v, c]) => `<li style="--c:var(${c})">${n} ${brl(v)}</li>`).join('');
  // quanto a reforma de 2026 economizou
  $('#reforma').innerHTML = r.red > 0 ? `💡 Com a nova regra de 2026, você deixa de pagar <b>${brl(r.red)}</b> de IR por mês${r.irrf === 0 ? ' — seu imposto foi <b>zerado</b>' : ''}.` : (e.bruto > 7350 ? '' : '');
  $('#linhas').innerHTML = `
    <dt>Salário bruto</dt><dd>${brl(e.bruto)}</dd>
    <dt>INSS <small>alíquota efetiva ${e.bruto ? num((r.inss.total / e.bruto) * 100, 2) : '0'}%${r.inss.teto ? ' · no teto' : ''}</small></dt><dd class="neg">− ${brl(r.inss.total)}</dd>
    <dt>Imposto de Renda <small>${r.irrf ? `alíquota efetiva ${num((r.irrf / e.bruto) * 100, 2)}%` : 'isento neste salário'}</small></dt><dd class="neg">− ${brl(r.irrf)}</dd>
    ${e.pensao ? `<dt>Pensão alimentícia</dt><dd class="neg">− ${brl(e.pensao)}</dd>` : ''}
    ${r.vt ? `<dt>Vale-transporte <small>6% do bruto</small></dt><dd class="neg">− ${brl(r.vt)}</dd>` : ''}
    ${e.outros ? `<dt>Outros descontos</dt><dd class="neg">− ${brl(e.outros)}</dd>` : ''}
    <dt class="total">Líquido</dt><dd class="total">${brl(r.liquido)}</dd>`;
  // INSS detalhado
  $('#t-inss').innerHTML = `<thead><tr><th>Faixa</th><th>Alíquota</th><th>Valor na faixa</th><th>Desconto</th></tr></thead><tbody>${r.inss.faixas.map((f) => `<tr class="${f.base ? '' : 'fora'}"><td>${brl(f.de ? f.de + 0.01 : 0)} a ${brl(f.ate)}</td><td>${num(f.aliq * 100, 1)}%</td><td>${brl(f.base)}</td><td>${brl(r2(f.valor))}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total INSS${r.inss.teto ? ' (limitado ao teto)' : ''}</td><td>${brl(r.inss.total)}</td></tr></tfoot>`;
  // IR passo a passo
  $('#t-irrf').innerHTML = `
    <p class="escolha">${r.usaSimpl ? `Usamos o <b>desconto simplificado</b> (${brl(SIMPLIFICADO)}), que foi maior que as deduções legais (${brl(r.legais)}).` : `Usamos as <b>deduções legais</b> (${brl(r.legais)}: INSS${e.dep ? ` + ${e.dep} dependente${e.dep > 1 ? 's' : ''} × ${brl(DEP)}` : ''}${e.pensao ? ' + pensão' : ''}), maiores que o desconto simplificado (${brl(SIMPLIFICADO)}).`}</p>
    <p>Base de cálculo: ${brl(e.bruto)} − ${brl(r.deducao)} = <b>${brl(r.base)}</b></p>
    <p>Pela tabela: ${r.t.aliq ? `${brl(r.base)} × ${num(r.t.aliq * 100, 1)}% − ${brl(r.t.ded)} = <b>${brl(r.t.imposto)}</b>` : '<b>isento</b> (base até R$ 2.428,80)'}</p>
    ${r.t.imposto ? `<p>Redução de 2026: ${e.bruto <= 5000 ? 'rendimento até R$ 5.000, o imposto é zerado' : e.bruto <= 7350 ? `R$ 978,62 − 0,133145 × ${brl(e.bruto)} = <b>${brl(r.red)}</b>` : 'rendimento acima de R$ 7.350, sem redução'}</p>` : ''}
    <p>Imposto retido: <b>${brl(r.irrf)}</b></p>`;
  $('#dep').textContent = dep;
}
// tabelas de referência
let ant = 0;
$('#tab-inss').innerHTML = INSS.map(([lim, a]) => { const t = `<tr><td>${ant ? `${brl(ant + 0.01)} a ` : 'Até '}${brl(lim)}</td><td>${num(a * 100, 1)}%</td></tr>`; ant = lim; return t; }).join('');
ant = 0;
$('#tab-ir').innerHTML = IR.map(([lim, a, d]) => { const t = `<tr><td>${lim === Infinity ? `Acima de ${brl(ant)}` : `${ant ? `${brl(ant + 0.01)} a ` : 'Até '}${brl(lim)}`}</td><td>${a ? num(a * 100, 1) + '%' : 'Isento'}</td><td>${d ? brl(d) : '—'}</td></tr>`; ant = lim; return t; }).join('') + `<tr><td colspan="3">Dependente: ${brl(DEP)} · desconto simplificado: ${brl(SIMPLIFICADO)}</td></tr>`;

/* ---------- Eventos ---------- */
$('#form').addEventListener('input', render);
$('#form').addEventListener('submit', (e) => e.preventDefault());
['#bruto', '#pensao', '#outros'].forEach((s) => $(s).addEventListener('blur', (e) => { const v = lerNum(e.target.value); e.target.value = v ? num(v) : ''; }));
$('#dep-mais').addEventListener('click', () => { dep = Math.min(10, dep + 1); render(); });
$('#dep-menos').addEventListener('click', () => { dep = Math.max(0, dep - 1); render(); });
$$('[data-v]').forEach((b) => b.addEventListener('click', () => { $('#bruto').value = num(+b.dataset.v); render(); }));

const f = banco.ler('tc_form', null);
if (f) { $('#bruto').value = f.bruto; dep = f.dep || 0; $('#pensao').value = f.pensao || ''; $('#outros').value = f.outros || ''; $('#vt').checked = !!f.vt; }
render();
