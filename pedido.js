// TEMPORÁRIO: teste de avisos pedido na conversa. O pedido é uma etiqueta no repositório, "aviso-<n>-<tipo>";
// só quem pode gravar no repositório consegue criar. Cada n é enviado uma vez, até o horário limite.
const ATE = '2026-12-31T03:00:00Z', REFS = 'https://github.com/diegocukier/studyhub/info/refs?service=git-upload-pack';
export async function ultimoPedido() {
  if (Date.now() > Date.parse(ATE)) return null;
  const r = await fetch(REFS, { headers: { 'User-Agent': 'git/2.43.0' }, cf: { cacheTtl: 0 } });
  if (!r.ok) { console.log('refs', r.status); return null }
  const p = [...(await r.text()).matchAll(/refs\/tags\/aviso-(\d+)-([a-z]+)/g)].map(x => ({ n: +x[1], tipo: x[2] })).sort((a, b) => b.n - a.n)[0];
  return p || null;
}
export const ativo = () => Date.now() < Date.parse(ATE);
