// Servidor de avisos do StudyHub: guarda a lista de avisos que o app manda e envia cada um na hora.
// Um objeto por aparelho (o id é um segredo criado no aparelho) e um para a chave de envio.
import { DurableObject } from 'cloudflare:workers';
import { envia, criaChave } from './push.js';
import { ultimoPedido, ativo } from './pedido.js'; // temporário

// temporário: texto usado quando o aparelho ainda não tem um aviso desse tipo na lista
const EXEMPLO = {
  antes: ['Matéria às 08:00', 'Começa em 15 min, sala CB01.', '#inicio'],
  depois: ['Faltou em alguma aula hoje?', 'Toque para marcar. Se você foi, não precisa fazer nada.', '#faltas'],
  semana: ['Seu resumo da semana chegou', 'Toque para ver suas faltas, as provas e o que vem na próxima semana.', '#resumo'],
  prova: ['Prova 1 (exemplo)', 'É amanhã.', '#datas'],
  trab: ['Entregar: Lista 1 (exemplo)', 'É amanhã.', '#trabalhos'],
  fer: ['Amanhã não tem aula', 'Feriado (exemplo). Se a faculdade mudou a data, ajuste em Datas.', '#datas'],
  matr: ['Alteração de matrícula começa hoje (exemplo)', 'Se você mudou a grade no app, faça a mesma mudança no sistema da faculdade.', '#grade']
};

const HOSTS = /^(web\.push\.apple\.com|[\w-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com)$/;
const MAX_ITENS = 2000, MAX_BYTES = 600000, ATRASO_MAX = 30 * 60000;
const json = (o, status = 200) => Response.json(o, { status, headers: { 'Cache-Control': 'no-store' } });
const texto = (v, n) => typeof v === 'string' && v.length <= n;

function subOk(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && HOSTS.test(u.hostname) && s.endpoint.length < 1000
      && /^[\w-]{80,100}$/.test(s.keys.p256dh) && /^[\w-]{20,30}$/.test(s.keys.auth);
  } catch { return false }
}
const itemOk = i => i && Number.isSafeInteger(i.t) && texto(i.titulo, 120) && texto(i.corpo, 1000) && texto(i.tag, 80) && /^#[\w:-]{0,60}$/.test(i.hash);

export class Avisos extends DurableObject {
  async chave() {
    let k = await this.ctx.storage.get('chave');
    if (!k) { k = await criaChave(); await this.ctx.storage.put('chave', k) }
    return k;
  }
  async guarda(sub, lista, origem) {
    const agora = Date.now();
    lista = lista.filter(i => i.t > agora).sort((a, b) => a.t - b.t)
      .map(({ t, titulo, corpo, tag, hash }) => ({ t, titulo, corpo, tag, hash }));
    await this.ctx.storage.put({ sub, lista, origem });
    await this.agenda(lista);
    return lista.length;
  }
  async agenda(lista) {
    if (lista.length) await this.ctx.storage.setAlarm(Math.max(Date.now() + 100, Math.min(...lista.map(i => i.re || i.t))));
    else await this.ctx.storage.deleteAlarm();
  }
  // temporário: registro dos aparelhos e envio do aviso pedido
  async registra(id) { await this.ctx.storage.put('r:' + id, 1) }
  async tira(id) { await this.ctx.storage.delete('r:' + id) }
  async pega(n) {
    if ((await this.ctx.storage.get('ultimo') || 0) >= n) return [];
    const ids = [...(await this.ctx.storage.list({ prefix: 'r:' })).keys()].map(k => k.slice(2));
    if (ids.length) await this.ctx.storage.put('ultimo', n);
    return ids;
  }
  async nota(k, v) { await this.ctx.storage.put('d:' + k, v) }
  async estado() { return { aparelhos: (await this.ctx.storage.list({ prefix: 'r:' })).size, ultimo: await this.ctx.storage.get('ultimo') || 0, ...Object.fromEntries([...(await this.ctx.storage.list({ prefix: 'd:' }))].map(([k, v]) => [k.slice(2), v])) } }
  async testa(tipo, n) {
    const x = (await this.ctx.storage.get('lista') || []).find(i => tipo !== 'semana' && i.tag.startsWith(tipo + '-')), [titulo, corpo, hash] = x ? [x.titulo, x.corpo, x.hash] : EXEMPLO[tipo];
    const s = await this.manda({ titulo, corpo, hash, tag: 'teste-' + n });
    return s;
  }
  async desliga() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll() }
  async manda(i) {
    const { sub, origem } = Object.fromEntries(await this.ctx.storage.get(['sub', 'origem']));
    if (!sub) return 0;
    const chave = await this.env.AVISOS.get(this.env.AVISOS.idFromName('chave')).chave();
    const msg = { web_push: 8030, notification: { title: i.titulo, body: i.corpo, tag: i.tag, lang: 'pt-BR', navigate: origem + '/' + i.hash } };
    try { return await envia(sub, msg, chave, origem) } catch (e) { console.log('falha no envio', e.message); return 599 }
  }
  async alarm() {
    const agora = Date.now(), lista = await this.ctx.storage.get('lista') || [];
    const vence = lista.filter(i => (i.re || i.t) <= agora + 500), resta = lista.filter(i => !vence.includes(i));
    // tira da lista antes de enviar: se algo falhar no meio, melhor perder um aviso que repetir vários
    await this.ctx.storage.put('lista', resta);
    const volta = [];
    for (const i of vence) {
      if (agora - i.t > ATRASO_MAX) continue;
      const s = await this.manda(i);
      if (s === 404 || s === 410) return this.desliga(); // o aparelho cancelou os avisos
      if (s === 429 || s >= 500) volta.push({ ...i, re: Date.now() + 60000 });
    }
    const atual = [...volta, ...(await this.ctx.storage.get('lista') || [])];
    if (volta.length) await this.ctx.storage.put('lista', atual);
    await this.agenda(atual);
  }
}

export default {
  async scheduled(ev, env) { // temporário: olha os pedidos a cada 4 s durante o minuto
    const o = n => env.AVISOS.get(env.AVISOS.idFromName(n));
    if (!ativo()) return;
    await o('registro').nota('ronda', new Date().toISOString());
    for (let i = 0, ult = 0; i < 14 && ativo(); i++) {
      if (i) await new Promise(r => setTimeout(r, 4000));
      try {
        const p = await ultimoPedido();
        if (!p || p.n <= ult || !Object.hasOwn(EXEMPLO, p.tipo)) continue;
        ult = p.n;
        for (const id of await o('registro').pega(p.n)) await o('registro').nota('envio', `${p.n} ${p.tipo}: ${await o('ap:' + id).testa(p.tipo, p.n)}, ${new Date().toISOString()}`);
      } catch (e) { await o('registro').nota('erro', e.message) }
    }
  },
  async fetch(req, env) {
    const u = new URL(req.url), obj = n => env.AVISOS.get(env.AVISOS.idFromName(n));
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (u.pathname === '/api/chave' && req.method === 'GET') return json({ chave: (await obj('chave').chave()).pub });
    if (u.pathname === '/api/estado' && ativo()) return json(await obj('registro').estado().catch(e => ({ falha: String(e?.stack || e) }))); // temporário: só contagens, nada do aparelho
    if (req.method !== 'POST' || (req.headers.get('Origin') && req.headers.get('Origin') !== u.origin)) return json({ erro: 'não permitido' }, 405);
    const t = await req.text();
    let b; try { b = JSON.parse(t) } catch { }
    if (t.length > MAX_BYTES || !b || !/^[0-9a-f]{64}$/.test(b.id)) return json({ erro: 'pedido inválido' }, 400);
    const o = obj('ap:' + b.id);
    if (u.pathname === '/api/avisos') {
      if (!subOk(b.sub) || !Array.isArray(b.lista) || b.lista.length > MAX_ITENS || !b.lista.every(itemOk)) return json({ erro: 'pedido inválido' }, 400);
      await obj('registro').registra(b.id).catch(() => {}); // temporário
      return json({ guardados: await o.guarda(b.sub, b.lista, u.origin) });
    }
    if (u.pathname === '/api/desligar') { await o.desliga(); await obj('registro').tira(b.id).catch(() => {}); return json({ ok: true }) }
    return json({ erro: 'não existe' }, 404);
  }
};
