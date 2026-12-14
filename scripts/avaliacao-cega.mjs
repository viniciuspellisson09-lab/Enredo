// Prepara as leituras em ordem aleatória. Apenas os cenários fictícios empacotados.
import { randomInt } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, ...logs] = process.argv.slice(2);
if (!out || !logs.length || logs.length > 2) {
  throw new Error('Use node scripts/avaliacao-cega.mjs PASTA_NOVA leitura1.jsonl [leitura2.jsonl]');
}

const scenes = ['writing', 'editorial'].flatMap((name) =>
  JSON.parse(
    readFileSync(
      new URL(`../crates/author-core/tests/fixtures/${name}.pt-BR.json`, import.meta.url),
      'utf8',
    ),
  ),
);

function load(path) {
  const raw = readFileSync(path);
  // O redirecionamento do Windows PowerShell 5 pode gravar UTF-16.
  const rows = raw
    .toString(raw[0] === 255 && raw[1] === 254 ? 'utf16le' : 'utf8')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const run = rows[0]?.test;
  if (!run?.model || !run.provider) throw new Error('Faltou o teste de ativação');
  const cases = rows.filter((row) => row.case != null);
  if (cases.length !== scenes.length) throw new Error('Use uma rodada completa com os 30 casos');
  cases.forEach((row, i) => {
    const scene = scenes[i];
    if (
      row.case !== i + 1 ||
      row.mode !== scene.mode ||
      row.model !== run.model ||
      row.provider !== run.provider ||
      row.sources !== (scene.companion ? 2 : 1)
    ) {
      throw new Error(`Dados divergentes no caso ${i + 1}`);
    }
    if (!row.error && !row.reading?.trim()) throw new Error('Gere a rodada com --leituras');
  });
  return cases;
}

const runs = logs.map(load);
const key = [];
const sheet = scenes.map(({ scene, mode, request, companion }, i) => {
  const rows = runs.map((run) => run[i]);
  if (rows.length === 2 && randomInt(2)) rows.reverse();
  const readings = rows.map((row, position) => {
    const id = `${i + 1}${position === 0 ? 'A' : 'B'}`;
    key.push({
      id,
      provider: row.provider,
      model: row.model,
      route: row.metrics?.route,
      error: row.error,
      totalMs: row.totalMs,
    });
    if (row.error) return { id, indisponivel: true };
    return {
      id,
      leitura: row.reading,
      evidencias: row.evidence,
      conflitos: row.conflicts,
      notas: {
        naturalidade: null,
        voz: null,
        utilidade: null,
        fatosCorretos: null,
        citacoesSustentam: null,
        justificativa: '',
      },
    };
  });
  return {
    caso: i + 1,
    modo: mode,
    pedido: request,
    fontes: companion ? [scene, companion.scene] : [scene],
    respostas: readings,
  };
});
// A pasta precisa ser nova para preservar tanto as notas quanto o pareamento.
mkdirSync(out);
for (const [name, data] of [
  ['chave.json', key],
  ['leituras.json', sheet],
]) {
  writeFileSync(join(out, name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}
