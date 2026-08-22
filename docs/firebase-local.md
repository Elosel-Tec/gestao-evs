# Backend local com Node.js + Firebase

## 1. Escopo e arquitetura

Este guia descreve como executar o frontend do Gestão EVS localmente e conectá-lo a um backend Node.js próprio usando Firebase Authentication e Cloud Firestore. O código atual do projeto foi construído com Express, tRPC, Drizzle ORM, MySQL/TiDB e autenticação Manus. Portanto, a integração Firebase é uma **rota de migração/adaptação**, não uma troca automática do banco existente.

Há duas opções práticas:

| Opção | Banco e autenticação | Quando escolher |
| --- | --- | --- |
| Execução atual | MySQL/TiDB + Drizzle + Manus OAuth | Para rodar exatamente o backend que está no repositório |
| Adaptação Firebase | Firestore + Firebase Authentication + Firebase Admin SDK | Para um backend independente, local e integrado ao frontend por tokens Firebase |

O servidor Node.js deve ser a fronteira de confiança. O navegador usa o Firebase Client SDK apenas para autenticar o usuário e obter um ID token. O backend recebe esse token por HTTPS, valida sua assinatura e validade com o Admin SDK e só então aplica membership, organização, unidade e papel. Essa é a sequência recomendada pela documentação oficial de verificação de tokens [1].

## 2. Pré-requisitos

Instale Node.js 22 ou superior, pnpm, Git e a Firebase CLI. Crie ou abra um projeto no [Firebase Console](https://console.firebase.google.com/), habilite Authentication e crie um banco Cloud Firestore em modo de produção ou teste controlado. O Admin Node.js SDK atualmente exige Node.js 22+ [2].

```bash
node --version
pnpm --version
firebase --version
```

Faça login na CLI e associe o diretório a um projeto Firebase:

```bash
firebase login
firebase projects:list
firebase use --add
```

## 3. Criar credenciais sem expô-las

No Firebase Console, abra **Project settings → Service accounts → Firebase Admin SDK** e gere uma chave privada apenas para desenvolvimento local. Salve o JSON fora do repositório, por exemplo em `~/.config/gestao-evs/firebase-service-account.json`.

Defina a variável na sessão do terminal:

```bash
export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/gestao-evs/firebase-service-account.json"
export FIREBASE_PROJECT_ID="seu-project-id"
```

Não coloque esse JSON em `client/`, `server/`, `public/`, no Git ou em mensagens. A documentação do Firebase recomenda credenciais padrão do ambiente Google quando disponíveis e, para servidores próprios, o uso seguro de uma chave de conta de serviço ou de `GOOGLE_APPLICATION_CREDENTIALS` [2].

## 4. Dependências do backend

No diretório do projeto, instale o Admin SDK e as dependências de uma API Express separada ou do adaptador que substituirá o acesso atual ao banco:

```bash
pnpm add firebase-admin
pnpm add -D tsx typescript @types/node
```

O projeto já usa Express e tRPC. A opção mais segura é preservar os routers tRPC e trocar os helpers de persistência por uma camada Firebase, em vez de criar endpoints REST paralelos.

## 5. Inicialização do Admin SDK

Crie um módulo server-side, por exemplo `server/firebase-admin.ts`:

```ts
import { getApps, initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const app = getApps()[0] ?? initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID,
});

export const firebaseAuth = getAuth(app);
export const firestore = getFirestore(app);
```

O `applicationDefault()` funciona com `GOOGLE_APPLICATION_CREDENTIALS` em ambiente local e pode usar credenciais padrão em ambientes Google. Não importe este módulo em código que seja enviado ao navegador.

## 6. Variáveis locais

Crie `.env.local` a partir de `.env.example` e preencha apenas na máquina local:

```dotenv
# Frontend Firebase Web SDK — valores públicos do app web
VITE_FIREBASE_API_KEY=replace-me
VITE_FIREBASE_AUTH_DOMAIN=seu-project-id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=seu-project-id
VITE_FIREBASE_STORAGE_BUCKET=seu-project-id.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=replace-me
VITE_FIREBASE_APP_ID=replace-me

# Backend — nunca prefixe com VITE_
FIREBASE_PROJECT_ID=seu-project-id
GOOGLE_APPLICATION_CREDENTIALS=/home/seu-usuario/.config/gestao-evs/firebase-service-account.json
```

Valores `VITE_*` são incorporados ao bundle do navegador e não devem conter segredos. A chave privada da conta de serviço e qualquer token administrativo pertencem somente ao backend.

## 7. Configuração do Firebase no frontend

Adicione uma inicialização client-side, por exemplo `client/src/lib/firebase.ts`:

```ts
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
```

Instale o SDK web se essa camada ainda não existir:

```bash
pnpm add firebase
```

Após o login, obtenha o ID token e envie-o no cabeçalho `Authorization`:

```ts
const token = await auth.currentUser?.getIdToken();
const response = await fetch("http://localhost:3000/api/health", {
  headers: { Authorization: `Bearer ${token}` },
});
```

Em produção, use HTTPS e configure CORS para aceitar somente os domínios aprovados.

## 8. Middleware de autenticação no Node.js

No backend, valide o token antes de qualquer procedure protegida:

```ts
import type { Request, Response, NextFunction } from "express";
import { firebaseAuth } from "./firebase-admin";

export async function requireFirebaseUser(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }

  try {
    res.locals.firebaseUser = await firebaseAuth.verifyIdToken(token);
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}
```

O frontend deve enviar o token obtido do usuário autenticado; o backend deve confiar apenas no `uid` devolvido por `verifyIdToken`, nunca em um `userId` livre recebido no corpo da requisição [1].

## 9. Modelo recomendado no Firestore

Para preservar as regras atuais do EVS OS, mantenha `organizationId` e `unitId` em todos os documentos operacionais. Uma estrutura inicial é:

| Coleção | Campos mínimos |
| --- | --- |
| `users` | `uid`, `name`, `email`, `createdAt` |
| `memberships` | `uid`, `organizationId`, `unitId`, `role`, `active` |
| `organizations` | `name`, `createdAt` |
| `units` | `organizationId`, `name`, `active` |
| `clients` | `organizationId`, `unitId`, `name`, `category`, métricas de recorrência |
| `bioimpedanceAssessments` | `organizationId`, `unitId`, `clientId`, métricas, `measuredAt`, `measuredBy` |
| `bioimpedanceAssessmentVersions` | `assessmentId`, snapshot anterior, `versionNumber`, `changedBy`, `changeReason` |
| `auditLogs` | `organizationId`, `unitId`, `actorId`, `action`, `entity`, `entityId`, `metadata` |

No servidor, valide a membership com uma consulta que inclua o `uid` autenticado, a organização, a unidade e o papel exigido. Não use apenas o `organizationId` vindo do frontend.

## 10. Exemplo de acesso ao Firestore

O Admin SDK permite ler e gravar no Firestore a partir de um ambiente privilegiado. O banco precisa estar criado antes das operações; em servidores, a autenticação ocorre por IAM/credenciais do Admin SDK [3].

```ts
import { FieldValue } from "firebase-admin/firestore";
import { firestore } from "./firebase-admin";

export async function createBioimpedance(input: {
  uid: string;
  organizationId: number;
  unitId: number;
  clientId: number;
  weightKg: number;
  measuredAt: Date;
}) {
  const membership = await firestore.collection("memberships")
    .where("uid", "==", input.uid)
    .where("organizationId", "==", input.organizationId)
    .where("unitId", "==", input.unitId)
    .where("active", "==", true)
    .limit(1)
    .get();

  if (membership.empty) throw new Error("FORBIDDEN");

  const ref = firestore.collection("bioimpedanceAssessments").doc();
  await ref.set({
    organizationId: input.organizationId,
    unitId: input.unitId,
    clientId: input.clientId,
    measuredBy: input.uid,
    weightKg: input.weightKg,
    measuredAt: input.measuredAt,
    createdAt: FieldValue.serverTimestamp(),
  });

  await firestore.collection("auditLogs").add({
    organizationId: input.organizationId,
    unitId: input.unitId,
    actorId: input.uid,
    action: "create",
    entity: "bioimpedance_assessment",
    entityId: ref.id,
    createdAt: FieldValue.serverTimestamp(),
  });

  return { id: ref.id };
}
```

Para correções, grave primeiro um snapshot em `bioimpedanceAssessmentVersions` em uma transação ou batch, atualize a avaliação e só então registre o `auditLogs`. Isso preserva a rastreabilidade mesmo quando uma leitura precisa ser corrigida.

## 11. Integração com o tRPC atual

O frontend atual usa hooks tRPC. Para manter o contrato, faça o contexto tRPC criar `ctx.user` a partir do `res.locals.firebaseUser`, e substitua progressivamente os helpers de `server/db.ts` por funções Firebase. Os nomes dos procedures podem permanecer, por exemplo:

```ts
workspace.bioimpedanceHistory.useQuery({
  organizationId,
  unitId,
  clientId,
});

workspace.updateBioimpedance.useMutation();
workspace.exportBioimpedancePdf.useQuery({
  organizationId,
  unitId,
  clientId,
});
```

A migração completa exige decidir se o Drizzle/MySQL continuará como fonte de verdade ou se o Firestore substituirá todas as tabelas. Não misture gravações da mesma entidade nos dois bancos sem uma estratégia explícita de sincronização, idempotência e recuperação de falhas.

## 12. Rodar frontend e backend localmente

Se o backend Firebase for um processo Node separado, use portas distintas:

```bash
# Terminal 1 — backend Firebase
pnpm exec tsx server/firebase-index.ts

# Terminal 2 — frontend Vite
pnpm dev
```

Configure no frontend uma variável como `VITE_API_BASE_URL=http://localhost:3001` e faça os hooks chamarem o backend Firebase. Se o backend permanecer no mesmo Express/tRPC do projeto, mantenha uma única porta e registre o middleware Firebase antes do adaptador tRPC.

Uma verificação mínima deve confirmar o fluxo inteiro:

```bash
curl http://localhost:3001/api/health
pnpm check
pnpm test
```

Depois, autentique um usuário no frontend, capture o ID token apenas em memória, execute uma consulta autorizada e confirme no Firebase Console a criação do documento e do log de auditoria.

## 13. Regras de segurança e produção

O Admin SDK ignora as regras de segurança do Firestore por operar com privilégios administrativos. Por isso, membership, organização, unidade e papel precisam ser verificados no backend. As regras do Firestore continuam importantes para acessos feitos diretamente pelo SDK web, mas não substituem a autorização server-side.

Mantenha os princípios abaixo durante a migração:

1. Nunca envie a chave privada para o frontend.
2. Nunca aceite `uid`, papel ou unidade como autoridade sem comparar com o token e a membership armazenada.
3. Registre correções de bioimpedância com justificativa, autor e snapshot anterior.
4. Use índices compostos do Firestore quando consultas por organização, unidade, cliente e data exigirem.
5. Separe projeto Firebase de desenvolvimento e produção.
6. Revogue chaves se houver qualquer exposição e não reutilize credenciais comprometidas.

## Referências oficiais

[1]: https://firebase.google.com/docs/auth/admin/verify-id-tokens "Firebase Authentication — Verify ID tokens"

[2]: https://firebase.google.com/docs/admin/setup "Firebase Admin SDK — Setup"

[3]: https://firebase.google.com/docs/firestore/manage-data/add-data "Cloud Firestore — Add and update data"
