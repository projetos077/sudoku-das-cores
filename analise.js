// Estatísticas simples do painel do pai (sem tela): medianas, comparação entre grupos e selos de confiança.
// Regra da casa: com poucos dias o painel descreve; só afirma melhora, piora ou diferença quando o teste sustenta.
(function (raiz) {
  'use strict';

  const mediana = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const media = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

  // erf (Abramowitz-Stegun 7.1.26): erro menor que 1,5e-7, de sobra para um p-valor.
  function erf(x) {
    const s = Math.sign(x), t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }

  // p bilateral do teste de Mann-Whitney (aproximação normal, com empates). null se algum grupo tem menos de 3.
  // ponytail: jogos do mesmo dia não são independentes; para decidir com mais rigor, usar um teste por dia.
  function mwuP(a, b) {
    const n1 = a.length, n2 = b.length;
    if (n1 < 3 || n2 < 3) return null;
    const todos = [...a.map(v => [v, 0]), ...b.map(v => [v, 1])].sort((x, y) => x[0] - y[0]), N = n1 + n2, rank = new Array(N);
    let empates = 0;
    for (let i = 0; i < N;) {
      let j = i;
      while (j + 1 < N && todos[j + 1][0] === todos[i][0]) j++;
      for (let k = i; k <= j; k++) rank[k] = (i + j) / 2 + 1;
      const t = j - i + 1; empates += t * t * t - t; i = j + 1;
    }
    let r1 = 0;
    todos.forEach((x, i) => { if (x[1] === 0) r1 += rank[i]; });
    const U = r1 - n1 * (n1 + 1) / 2, mu = n1 * n2 / 2, dp = Math.sqrt(n1 * n2 / 12 * ((N + 1) - empates / (N * (N - 1))));
    if (!dp) return 1;
    const z = Math.max(0, Math.abs(U - mu) - 0.5) / dp;
    return Math.min(1, 2 * (1 - 0.5 * (1 + erf(z / Math.SQRT2))));
  }

  // Selo de confiança. `comparacoes`: quantas comparações foram olhadas para achar esta (corrige o "achar por acaso").
  const selo = (p, comparacoes = 1) => (p == null ? 'poucos dados' : p * comparacoes < 0.05 ? 'indício' : p < 0.05 ? 'indício fraco' : 'sem diferença clara');

  // Jogo fora do padrão: erros demais ou mais de 4 vezes o tempo normal. Pesa sozinho nas médias, por isso é apontado à parte.
  const fora = (j, medianaMs) => j.erros >= 10 || (j.duracaoMs > 4 * medianaMs && j.duracaoMs > 120000);

  // Um item por dia de trilha (etapa), em ordem: { etapa, data, jogos, erros, medMs, mediaMs }.
  function porDia(jogos, dataDe) {
    const g = {};
    jogos.forEach(j => (g[j.etapa] ||= []).push(j));
    return Object.keys(g).map(Number).sort((a, b) => a - b).map(etapa => {
      const js = g[etapa].slice().sort((a, b) => a.partida - b.partida), tempos = js.map(j => j.duracaoMs);
      return { etapa, data: dataDe(js.reduce((m, j) => (j.fim > m ? j.fim : m), js[0].fim)), jogos: js, erros: js.reduce((s, j) => s + j.erros, 0), medMs: mediana(tempos), mediaMs: media(tempos) };
    });
  }

  // Começo contra fim da série (metades). Só com 10 dias ou mais; antes disso, null.
  function tendencia(dias) {
    if (dias.length < 10) return null;
    const k = dias.length >> 1, ini = dias.slice(0, k), fim = dias.slice(-k), tempos = ds => ds.flatMap(d => d.jogos.map(j => j.duracaoMs));
    const comp = (a, b) => ({ ini: mediana(a), fim: mediana(b), p: mwuP(a, b) });
    return { erros: comp(ini.map(d => d.erros), fim.map(d => d.erros)), tempo: comp(tempos(ini), tempos(fim)) };
  }
  const direcao = t => (t && t.p != null && t.p < 0.05 ? (t.fim < t.ini ? 'caiu' : 'subiu') : 'indefinida');

  // Em quantos dias completos a média por jogo ficaria dentro de cada limite (em segundos).
  function limites(dias, atualS, candidatos = [60, 50, 45]) {
    const completos = dias.filter(d => d.jogos.length >= 6);
    return [atualS, ...candidatos.filter(c => c < atualS)].map(s => ({ s, dias: completos.filter(d => d.mediaMs / 1000 <= s).length, de: completos.length }));
  }

  // Indícios por posição do jogo no dia, estilo de peça e horário. Cada um com selo de confiança.
  function detalhes(jogos, estiloDoJogo) {
    const ok = jogos.filter(j => !fora(j, mediana(jogos.map(x => x.duracaoMs))));
    const vs = (sel, valor) => { const a = ok.filter(sel).map(valor), b = ok.filter(j => !sel(j)).map(valor); return { a, b, p: mwuP(a, b) }; };
    const posicoes = [1, 2, 3, 4, 5, 6].map(pos => ({ pos, ...vs(j => j.partida === pos, j => j.erros) })).filter(x => x.a.length);
    const pior = posicoes.reduce((m, x) => (media(x.a) > media(m.a) ? x : m), posicoes[0]);
    const estilos = [...new Set(ok.map(j => estiloDoJogo(j.etapa, j.partida)))];
    const porEstilo = estilos.flatMap(e => ['erros', 'duracaoMs'].map(m => ({ estilo: e, medida: m, ...vs(j => estiloDoJogo(j.etapa, j.partida) === e, j => j[m]) }))).filter(x => x.p != null);
    const melhorEstilo = porEstilo.reduce((m, x) => (!m || x.p < m.p ? x : m), null);
    const hora = j => new Date(j.fim).getHours() < 12;
    const hErr = vs(hora, j => j.erros), hTmp = vs(hora, j => j.duracaoMs), pH = Math.min(hErr.p ?? 1, hTmp.p ?? 1);
    return {
      posicao: pior && { pos: pior.pos, mediaPos: media(pior.a), mediaOutros: media(pior.b), selo: selo(pior.p, posicoes.length) },
      estilo: { selo: melhorEstilo ? selo(melhorEstilo.p, porEstilo.length) : 'poucos dados', estilo: melhorEstilo && melhorEstilo.estilo, medida: melhorEstilo && melhorEstilo.medida, jogosPorEstilo: estilos.length ? Math.round(ok.length / estilos.length) : 0, total: estilos.length,
        mediaEstilo: melhorEstilo && media(melhorEstilo.a), mediaOutros: melhorEstilo && media(melhorEstilo.b) },
      horario: { selo: hErr.p == null || hTmp.p == null ? 'poucos dados' : selo(pH, 2) },
    };
  }

  const Analise = { mediana, media, mwuP, selo, fora, porDia, tendencia, direcao, limites, detalhes };
  if (typeof module !== 'undefined') module.exports = Analise;
  else raiz.Analise = Analise;
})(this);
