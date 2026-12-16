# Changelog

## 1.2.2 · 2026-12-16
- Atualização: ao achar versão nova, abre um **popup com as novidades** (corpo do Release) e pergunta "Atualizar agora" ou "Depois". O download só começa depois de aceitar; ao terminar, "Reiniciar e atualizar".
- A verificação agora se repete a cada 3 horas (antes era só ao abrir o app) e grava `updater.log` na pasta de dados do app, para diagnóstico.

## 1.2.1 · 2026-12-16
- Versão de teste do auto-update (sem mudanças funcionais).

## 1.2.0 · 2026-12-16
- **Atualização automática.** O instalador (Setup) consulta os Releases do GitHub ao abrir, baixa a versão nova em segundo plano e mostra "Reiniciar e atualizar" (ou instala ao fechar o app). A versão portátil só avisa que há versão nova, com botão para baixar.
- Ajuda → **Procurar atualizações…** e, em Ajuda → Sobre, a opção **Verificar atualizações automaticamente** (desligável). É a única chamada de rede que o app faz por conta própria.
- Para o auto-update funcionar, cada Release precisa levar também `latest.yml` e o `.blockmap` do Setup (o workflow `windows` já gera).

## 1.1.4 · 2026-12-16
- Body em modo **XML**: novo botão **Formatar XML** (antes só havia para JSON e SOAP).

## 1.1.3 · 2026-12-14
- gRPC com `.proto`: o mesmo arquivo em duas pastas (ex.: o original e a cópia em `protos/` do workspace, ou caminhos com barras/maiúsculas diferentes) causava `duplicate name 'Servico' in Namespace …`. Agora cópias idênticas viram um arquivo só; se forem diferentes, o erro diz quais arquivos declaram o mesmo nome.
- Tipos usados só em `"@type"` de um `Any` (ex.: `type.googleapis.com/pacote.Tipo`), que nenhum `.proto` importa, eram recusados com `Tipo do Any desconhecido`. Agora o Jaiminho acha o `.proto` que declara o tipo na pasta raiz e carrega junto.

## 1.1.2 · 2026-12-14
- Importar comando `grpcurl` com caminhos do Windows: `-proto '/C:/Users/…'` (barra antes da letra do drive, comum ao copiar de links) dava "Import não encontrado: C:\C:\Users…". Agora o prefixo é removido ao importar e ao carregar pedidos já salvos. Caminhos `D:\pasta` sem aspas mantêm as barras, e `-import-path` repetido é unificado.

## 1.1.1 · 2026-11-23
- gRPC com `.proto`: quando um arquivo usa um tipo de outro `.proto` **sem importá-lo** (o `protoc` recusaria, Postman e Kreya aceitam), o Jaiminho acha o arquivo que declara o tipo na pasta raiz ou ao redor, carrega junto e avisa quais foram carregados. Sem candidato, o erro diz qual tipo falta e o que fazer.
- Novo botão **+ Pasta raiz** (Schema → Arquivos .proto) e opção **Carregar todos os .proto** das pastas raiz.

## 1.1.0 · 2026-10-30

**Novo**
- Versão **web**: a mesma interface num navegador, com o motor no servidor (`apps/web`, `npm run web`). Login (HTTP Basic, vários usuários), seletor de pastas do servidor, envio de arquivos do computador, download das exportações. Ver `docs/web-docker.md`.
- Versão **Docker** (`Dockerfile`, `docker-compose.yml`, `.env.example`): volume `/data`, healthcheck, usuário sem root.
- **Multi-seleção** na árvore (Ctrl/Shift+clique): arrastar várias requests de uma vez para outra coleção/pasta e apagar em lote.
- **Layout lado a lado** entre request e resposta, com botão ao lado de Salvar (a escolha é lembrada).
- **Ctrl+F** funciona: busca no editor/resposta em foco, ou no filtro da árvore.

**Corrigido**
- Ctrl+Enter enviava a request, mas também quebrava a linha do JSON.
- Janelas estreitas (≤ ~1100 px): o conteúdo ficava mais largo que a janela e cortava o botão Enviar.
- Contraste dos botões do painel de busca nos três temas.
- Diálogos da versão web: foco preso, `aria-modal`, foco devolvido ao fechar.

**Segurança (web):** CSRF, limite de caminhos à raiz do servidor (inclui links simbólicos), bloqueio após 10 senhas erradas, arquivos de segredo com permissão 0600.

## 1.0.0 · 2026-10
- Primeira versão estável: HTTP/JSON, XML/SOAP e gRPC (TLS, mTLS, reflection, `.proto`), workspaces em YAML, ambientes e segredos, scripts `pm.*`, runner com CSV/JSON, importar/exportar Postman/OpenAPI/cURL, mocks locais, instalador e versão portátil para Windows.
- Importação do Swagger UI respeita `?urls.primaryName=` e informa os grupos disponíveis.
