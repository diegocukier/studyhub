// Web Push sem bibliotecas: criptografia da mensagem (RFC 8291) e assinatura do servidor (VAPID, RFC 8292).
const te = new TextEncoder(), S = crypto.subtle, EC = { name: 'ECDH', namedCurve: 'P-256' }, DSA = { name: 'ECDSA', namedCurve: 'P-256' };
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const de64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const junta = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length } return o };
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

export async function criaChave() {
  const k = await S.generateKey(DSA, true, ['sign', 'verify']);
  return { priv: await S.exportKey('jwk', k.privateKey), pub: b64(await S.exportKey('raw', k.publicKey)) };
}
export async function cifra(sub, txt) {
  const ua = de64(sub.keys.p256dh), auth = de64(sub.keys.auth), salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await S.generateKey(EC, true, ['deriveBits']), as = new Uint8Array(await S.exportKey('raw', k.publicKey));
  const seg = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', ua, EC, false, []) }, k.privateKey, 256));
  const ikm = await hkdf(auth, seg, junta(te.encode('WebPush: info\0'), ua, as), 32);
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const ct = await S.encrypt({ name: 'AES-GCM', iv: nonce }, await S.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), junta(te.encode(txt), new Uint8Array([2])));
  return junta(salt, new Uint8Array([0, 0, 16, 0, 65]), as, new Uint8Array(ct));
}
export async function assina(endpoint, chave, origem) {
  const p = o => b64(te.encode(JSON.stringify(o)));
  const t = p({ typ: 'JWT', alg: 'ES256' }) + '.' + p({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: origem });
  const k = await S.importKey('jwk', chave.priv, DSA, false, ['sign']);
  return t + '.' + b64(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, te.encode(t)));
}
export async function envia(sub, msg, chave, origem) {
  const r = await fetch(sub.endpoint, {
    method: 'POST', body: await cifra(sub, JSON.stringify(msg)), redirect: 'manual',
    headers: { Authorization: `vapid t=${await assina(sub.endpoint, chave, origem)}, k=${chave.pub}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '1800', Urgency: 'high' }
  });
  if (!r.ok) console.log('envio recusado', r.status, (await r.text()).slice(0, 200));
  return r.status;
}
