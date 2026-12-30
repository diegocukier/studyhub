// TEMPORÁRIO: teste de avisos pedido na conversa. O pedido é o arquivo pedido.txt ("<n> <tipo>") no ramo avisos-teste;
// só quem pode gravar no repositório consegue mudar. Cada n é enviado uma vez, até o horário limite.
const ATE = '2026-12-31T03:00:00Z', R = 'diegocukier/studyhub', H = { headers: { 'User-Agent': 'git/2.43.0' } };
let visto = '', pedido = null;
export async function ultimoPedido() {
  const r = await fetch(`https://github.com/${R}/info/refs?service=git-upload-pack`, H);
  if (!r.ok) throw Error('refs ' + r.status);
  const sha = (await r.text()).match(/([0-9a-f]{40}) refs\/heads\/avisos-teste\n/)?.[1];
  if (!sha) return null;
  if (sha !== visto) {
    const f = await fetch(`https://raw.githubusercontent.com/${R}/${sha}/pedido.txt`, H);
    if (!f.ok) throw Error('pedido ' + f.status);
    const m = (await f.text()).match(/^(\d+) ([a-z]+)\s*$/);
    pedido = m && { n: +m[1], tipo: m[2] }; visto = sha;
  }
  return pedido;
}
export const ativo = () => Date.now() < Date.parse(ATE);
