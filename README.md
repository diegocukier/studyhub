# StudyHub

App pessoal de semestre (grade, faltas, datas, notas, trabalhos e avisos) para instalar pela Tela de Início do iPhone.

- `public/`: o app. Os dados ficam só no aparelho.
- `worker.js` e `push.js`: servidor de avisos (Cloudflare Workers, plano grátis). Guarda só o endereço de envio do aparelho e a lista de avisos (hora e texto).
- `wrangler.jsonc`: configuração da publicação.

Publicar: na Cloudflare, em Workers & Pages, criar um Worker importando este repositório. O comando de publicação é `npx wrangler deploy`. Não há segredos para configurar: a chave de envio é criada sozinha no primeiro uso.

Ao mudar arquivos de `public/`, aumente o número em `V` no `sw.js`.
