'use strict';
// Compatibilidade com arquivos reais: .proto aceitos pelo protoc e página do Swagger UI salva como HTML.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getMocks, closeMocks, tmpWorkspace } = require('./helpers');
const E = require('../src');

let m;
test.before(async () => { m = await getMocks(); });
test.after(closeMocks);

function writeProtos() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compat-'));
  fs.mkdirSync(path.join(dir, 'validate'));
  fs.writeFileSync(path.join(dir, 'validate', 'validate.proto'), `syntax = "proto3";
package validate;
import "google/protobuf/descriptor.proto";
import "google/protobuf/duration.proto";
extend google.protobuf.FieldOptions { optional FieldRules rules = 1071; }
message FieldRules { optional StringRules string = 14; optional RepeatedRules repeated = 18; }
message StringRules { optional bool min_len = 1; }
message RepeatedRules { optional uint64 max_items = 2; }
`);
  fs.writeFileSync(path.join(dir, 'svc.proto'), `syntax = "proto3";
package demo.v1;
import "validate/validate.proto";
import "google/protobuf/wrappers.proto";
message Item {
  google.protobuf.BoolValue ok = 1 [(validate.rules) = {string:{min_len:true}}];
  repeated string tags = 2 [(validate.rules) = {repeated: {max_items: 100}}];;
}
message Empty {};
service Demo { rpc Get (Empty) returns (Item); };
`);
  return dir;
}

test('.proto com import de google/protobuf/descriptor.proto e ";;" (aceitos pelo protoc) carrega', async () => {
  const dir = writeProtos(); const ws = tmpWorkspace();
  const req = { kind: 'grpc', name: 'x', url: 'grpc://localhost:1', grpc: { method: '', message: '{}', metadata: [], schema: { source: 'proto', files: [path.join(dir, 'svc.proto')], importPaths: [dir] }, options: {} } };
  const d = await E.grpc.describe(ws, { request: req, refresh: true });
  const svc = (d.services || []).find((s) => s.name === 'demo.v1.Demo');
  assert.ok(svc, JSON.stringify(d.services));
  assert.equal(svc.methods.length, 1);
});

test('o patch de leitura de .proto não vaza para outros arquivos', () => {
  const f = path.join(os.tmpdir(), `x-${Date.now()}.txt`); fs.writeFileSync(f, 'a;;b');
  assert.equal(fs.readFileSync(f, 'utf8'), 'a;;b');
  const g = path.join(os.tmpdir(), `x-${Date.now()}.proto`); fs.writeFileSync(g, 'a;;b');
  assert.equal(fs.readFileSync(g, 'utf8'), 'a;;b');
});

const PAGE = (origin) => `<!DOCTYPE html>
<!-- saved from url=(0050)${origin}/swagger-ui/index.html?urls.primaryName=Orders -->
<html><body><div id="swagger-ui"><section class="swagger-ui"><div class="info"><hgroup class="main"><h2 class="title">Orders API<span><small><pre class="version"> 1.0 </pre></small></span></h2><a class="link"><span class="url"> /gw/api/v1/orders</span></a></hgroup></div>
<div class="opblock opblock-post" id="a"><div class="opblock-summary opblock-summary-post"><button class="opblock-summary-control"><span class="opblock-summary-method">POST</span><div class="opblock-summary-path-description-wrapper"><span class="opblock-summary-path" data-path="/v1/orders/create"><a><span>/v1/orders/create</span></a></span><div class="opblock-summary-description">Cria pedido</div></div></button></div></div>
<div class="opblock opblock-get" id="b"><div class="opblock-summary opblock-summary-get"><button class="opblock-summary-control"><span class="opblock-summary-method">GET</span><div class="opblock-summary-path-description-wrapper"><span class="opblock-summary-path" data-path="/v1/orders/list"><a><span>/v1/orders/list</span></a></span></div></button></div></div>
</section></div></body></html>`;

test('Página salva do Swagger UI (HTML): sem rede reconstrói requests e estima o baseUrl', async () => {
  const ws = tmpWorkspace();
  const r = await E.importAuto(ws, { text: PAGE('http://127.0.0.1:1'), fileName: 'Swagger UI.html' });
  assert.equal(r.fromSavedPage, 'dom'); assert.equal(r.requests, 2);
  assert.ok(r.warnings.some((w) => /estimado/.test(w)));
  const col = ws.tree().collections[0];
  assert.equal(col.name, 'Orders API');
  const reqs = col.children.map((c) => ws.get(c.id));
  assert.deepEqual(reqs.map((x) => x.method).sort(), ['GET', 'POST']);
  assert.ok(reqs.every((x) => x.url.startsWith('{{baseUrl}}/v1/orders/')));
  assert.equal(ws.get(col.id).vars.find((v) => v.key === 'baseUrl').value, 'http://127.0.0.1:1/gw/api');
  assert.equal(reqs.find((x) => x.method === 'POST').name, 'Cria pedido');
});

test('Página salva do Swagger UI: com rede baixa a especificação de verdade', async () => {
  const ws = tmpWorkspace();
  const html = PAGE(m.urls.http).replace('/gw/api/v1/orders', '/v3/api-docs');
  const r = await E.importAuto(ws, { text: html, fileName: 'Swagger UI.html' });
  assert.equal(r.fromSavedPage, 'spec');
  assert.equal(ws.tree().collections[0].name, 'Jaiminho Mock - Travellers API');
});

test('Any com tipo embutido (StringValue) que nenhum .proto importou: JSON → bytes → JSON', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'any-'));
  fs.writeFileSync(path.join(dir, 'a.proto'), `syntax = "proto3";
package demo.v1;
import "google/protobuf/any.proto";
message Msg { map<string, google.protobuf.Any> attrs = 1; bytes img = 2; }
service S { rpc Do (Msg) returns (Msg); }
`);
  const ws = tmpWorkspace();
  const req = { kind: 'grpc', name: 'x', url: 'grpc://localhost:1', grpc: { method: '', message: '{}', metadata: [], schema: { source: 'proto', files: [path.join(dir, 'a.proto')], importPaths: [dir] }, options: {} } };
  const d = await E.grpc.describe(ws, { request: req, refresh: true });
  const { jsonToMessage, messageToJson } = require('../src/grpc/json');
  const T = d.schema.root.lookupType('demo.v1.Msg');
  const sample = E.grpc.sample(T);
  const msg = jsonToMessage(T, sample, d.schema.root);
  const bytes = T.encode(msg).finish();
  const back = messageToJson(T, T.decode(bytes), d.schema.root);
  assert.equal(back.attrs.chave['@type'], 'type.googleapis.com/google.protobuf.StringValue');
  assert.equal(back.attrs.chave.value, 'texto');
  assert.equal(back.img, 'AQID');
});

test('URL da página do Swagger UI com ?urls.primaryName= importa o grupo certo (springdoc)', async () => {
  const mk = (t) => JSON.stringify({ openapi: '3.0.0', info: { title: t, version: '1' }, paths: { [`/${t}/ping`]: { get: { summary: t } } } });
  const fetchText = async (u) => {
    const p = new URL(u).pathname;
    if (p === '/swagger-ui/index.html') return { status: 200, body: '<html>swagger-ui</html>' };
    if (p === '/v3/api-docs/swagger-config') return { status: 200, body: JSON.stringify({ urls: [{ name: 'Alpha', url: '/g/alpha' }, { name: 'Beta', url: '/g/beta' }] }) };
    if (p === '/g/alpha') return { status: 200, body: mk('alpha') };
    if (p === '/g/beta') return { status: 200, body: mk('beta') };
    return { status: 404, body: '' };
  };
  const base = 'https://x.local/swagger-ui/index.html';
  const ws = tmpWorkspace();
  await E.openapi.importOpenApi(ws, { url: `${base}?urls.primaryName=Beta`, fetchText }, {});
  assert.equal(ws.tree().collections[0].name, 'beta');
  await assert.rejects(() => E.openapi.importOpenApi(tmpWorkspace(), { url: `${base}?urls.primaryName=Zeta`, fetchText }, {}), /Grupo "Zeta" não existe.*Alpha, Beta/);
  const ws2 = tmpWorkspace();
  await E.openapi.importOpenApi(ws2, { url: base, fetchText }, {});
  assert.equal(ws2.tree().collections[0].name, 'alpha');
});

test('.proto sem o import de um tipo usado: acha o arquivo que o declara (pasta raiz, ao redor) e avisa; sem candidato, erro claro', () => {
  const S = require('../src/grpc/schema');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'jprotos-'));
  fs.mkdirSync(path.join(raiz, 'eu', 'x'), { recursive: true }); fs.mkdirSync(path.join(raiz, 'comum'), { recursive: true });
  const svc = path.join(raiz, 'eu', 'x', 'servico.proto');
  fs.writeFileSync(svc, 'syntax = "proto3";\npackage eu.x.v1;\nservice Svc { rpc Verifica (Pedido) returns (Resposta); }\nmessage Pedido { comum.Pessoa pessoa = 1; Estado estado = 2; }\nmessage Resposta { bool ok = 1; }\nmessage Estado { int32 n = 1; }\n');
  fs.writeFileSync(path.join(raiz, 'comum', 'pessoa.proto'), 'syntax = "proto3";\npackage comum;\n// message Falsa {}\nmessage Pessoa { string nome = 1; Aninhada a = 2; message Aninhada { string x = 1; } }\n');
  // 1) só o arquivo principal, sem pasta nenhuma: acha nas pastas ao redor
  const r1 = S.loadProtoFiles([svc], [], raiz);
  assert.deepEqual(r1.jaiminhoAuto.map((f) => path.relative(raiz, f)), [path.join('comum', 'pessoa.proto')]);
  assert.equal(S.listServices(r1).length, 1);
  // 2) com a pasta raiz nos import paths
  const r2 = S.loadProtoFiles([svc], [raiz], raiz);
  assert.equal(r2.jaiminhoAuto.length, 1);
  // 3) selecionando os dois, não precisa de nada automático
  const r3 = S.loadProtoFiles([svc, path.join(raiz, 'comum', 'pessoa.proto')], [], raiz);
  assert.equal(r3.jaiminhoAuto.length, 0);
  // 4) tipo que não existe em lugar nenhum: erro que diz o tipo e o que fazer
  const so = fs.mkdtempSync(path.join(os.tmpdir(), 'jsolo-'));
  fs.writeFileSync(path.join(so, 'a.proto'), 'syntax = "proto3";\npackage a;\nmessage M { nao.Existe x = 1; }\nservice S { rpc R (M) returns (M); }\n');
  assert.throws(() => S.loadProtoFiles([path.join(so, 'a.proto')], [], so), /tipo "nao\.Existe".*usado em a\.M.*Pasta raiz/);
  // 5) "carregar todos" da pasta raiz via getSchema
  return S.getSchema(null, { source: 'proto', files: [], importPaths: [raiz], loadAll: true }).then((sc) => { assert.equal(sc.services.length, 1); });
});

test('grpcurl colado com caminhos do Windows: "/C:/…" vira "C:/…", barras sem aspas são mantidas, import-path repetido some', () => {
  const { importGrpcurl, tokenize } = require('../src/io/grpcurl');
  const S = require('../src/grpc/schema');
  const r = importGrpcurl(`grpcurl \\
    -insecure \\
    -H 'x-alvo':'abc' \\
    -emit-defaults \\
    -proto '/C:/Users/ana/Desktop/proto/pkg/ext/query.v1.proto' \\
    -import-path '/C:/Users/ana/Desktop/proto/pkg/ext' \\
    -import-path 'D:\\repo\\broker\\src\\main\\protobuf' \\
    -import-path D:\\repo\\broker\\src\\main\\protobuf \\
    -d '{"a":1}' \\
    'host.local:50051' \\
    pkg.ext.query.v1.QueryChannelService.Query`);
  const g = r.grpc;
  assert.deepEqual(g.schema.files, ['C:/Users/ana/Desktop/proto/pkg/ext/query.v1.proto']);
  assert.deepEqual(g.schema.importPaths, ['C:/Users/ana/Desktop/proto/pkg/ext', 'D:\\repo\\broker\\src\\main\\protobuf']);
  assert.deepEqual(g.metadata, [{ key: 'x-alvo', value: 'abc' }]);
  assert.equal(g.method, 'pkg.ext.query.v1.QueryChannelService/Query');
  assert.equal(r.url, 'grpcs://host.local:50051');
  assert.deepEqual(tokenize('-import-path D:\\a\\b'), ['-import-path', 'D:\\a\\b']);
  // pedidos já salvos com o prefixo errado também são corrigidos ao carregar
  assert.equal(S.normPath('/C:/x/y.proto'), 'C:/x/y.proto');
  assert.equal(S.normPath('file:///D:/x'), 'D:/x');
  assert.equal(S.normPath('/home/u/x.proto'), '/home/u/x.proto');
});

test('gRPC: mesmo .proto em duas pastas não dá "duplicate name"; tipo só citado em @type (Any) é carregado sozinho', async () => {
  const S = require('../src/grpc/schema');
  const { jsonToMessage } = require('../src/grpc/json');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-dup-'));
  const mk = (dir) => {
    fs.mkdirSync(path.join(dir, 'pkg'), { recursive: true }); fs.mkdirSync(path.join(dir, 'outro'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'pkg/q.proto'), 'syntax = "proto3";\npackage pkg.q;\nimport "google/protobuf/any.proto";\nservice Svc { rpc Q (Req) returns (Req); }\nmessage Req { google.protobuf.Any h = 1; }\n');
    fs.writeFileSync(path.join(dir, 'outro/t.proto'), 'syntax = "proto3";\npackage outro.v1;\nmessage Escolha { string n = 1; }\n');
  };
  const A = path.join(base, 'a'), B = path.join(base, 'b'); mk(A); mk(B);
  const body = '{"h":{"@type":"type.googleapis.com/outro.v1.Escolha","n":"x"}}';
  // original + cópia idêntica (ex.: protos/ do workspace) + "carregar todos"
  const sc = await S.getSchema(null, { source: 'proto', files: [path.join(A, 'pkg/q.proto'), path.join(B, 'pkg/q.proto')], importPaths: [A, B], loadAll: true, needTypes: ['outro.v1.Escolha'] });
  assert.equal(sc.services.length, 1);
  // sem "carregar todos": o tipo do Any é achado pela pasta raiz
  const sc2 = await S.getSchema(null, { source: 'proto', files: [path.join(A, 'pkg/q.proto')], importPaths: [A], needTypes: ['outro.v1.Escolha'] });
  const m = sc2.root.lookupService('pkg.q.Svc').methods.Q; m.resolve();
  assert.doesNotThrow(() => jsonToMessage(m.resolvedRequestType, JSON.parse(body), sc2.root));
  // arquivos diferentes com o mesmo nome: erro explica onde estão
  fs.appendFileSync(path.join(B, 'pkg/q.proto'), '// editado\n');
  await assert.rejects(S.getSchema(null, { source: 'proto', files: [path.join(A, 'pkg/q.proto'), path.join(B, 'pkg/q.proto')], importPaths: [] }), /mais de um \.proto/);
});
