# Gestão EVS

**Repositório público:** [github.com/Elosel-Tec/gestao-evs](https://github.com/Elosel-Tec/gestao-evs)

Plataforma web full-stack para operação de Espaços de Vida Saudável, com vendas, estoque, compras, clientes, equipe, financeiro, auditoria e acompanhamento de bioimpedância.

> **Estado atual:** o projeto executa, por padrão, com React/Vite no frontend, Express/tRPC no backend, Drizzle ORM e MySQL/TiDB, além da autenticação integrada ao ambiente Manus. Este repositório também contém um guia de migração e execução local usando **Node.js + Firebase**, conforme descrito em [`docs/firebase-local.md`](docs/firebase-local.md).

## Funcionalidades principais

| Área | Recursos implementados |
| --- | --- |
| Operação | Dashboard, vendas, estoque, compras e fornecedores |
| CRM | Clientes, recorrência, follow-ups e evolução de bioimpedância |
| Governança | Membership por organização/unidade, papéis e auditoria |
| Relatórios | Prévias filtradas, exportação CSV e PDF de bioimpedância |
| Qualidade | TypeScript sem erros e suíte Vitest automatizada |

## Requisitos

O caminho recomendado para desenvolvimento local usa Node.js 22 ou superior, pnpm 9 ou superior e uma instância MySQL/TiDB acessível. Para a alternativa Firebase, também é necessário um projeto Firebase com Authentication e Cloud Firestore habilitados. A documentação oficial do Firebase recomenda o Admin Node.js SDK em servidores Node.js 22+ [1].

## Execução rápida com o backend atual

```bash
pnpm install
cp docs/env.example .env.local
# Preencha DATABASE_URL e os demais valores exigidos pelo ambiente de execução.
pnpm check
pnpm test
pnpm dev
```

O frontend fica disponível na porta configurada pelo servidor de desenvolvimento. Não commite `.env`, chaves de serviço Firebase, tokens, arquivos de configuração do ambiente ou qualquer credencial.

## Execução com Node.js + Firebase

O passo a passo completo está em [`docs/firebase-local.md`](docs/firebase-local.md). Ele explica a criação do projeto Firebase, configuração do Admin SDK, autenticação por ID token, estrutura recomendada de coleções, integração do frontend com o backend e as diferenças em relação ao backend atual.

A integração Firebase proposta deve manter o servidor como camada confiável: o frontend obtém um ID token após o login, envia o token por HTTPS, e o backend valida o token com `verifyIdToken()` antes de consultar Firestore ou executar mutações [2]. O Admin SDK possui privilégios administrativos; portanto, nunca exponha credenciais de serviço no navegador [1].

## Scripts

| Comando | Finalidade |
| --- | --- |
| `pnpm dev` | Executa o servidor Express/tRPC em modo de desenvolvimento |
| `pnpm check` | Executa a verificação TypeScript |
| `pnpm test` | Executa a suíte Vitest |
| `pnpm build` | Gera os artefatos de frontend e backend |
| `pnpm start` | Executa o bundle de produção |

## Segurança para colaboradores

Antes de abrir um pull request, confirme que o diff não contém `.env`, chaves privadas, tokens, URLs de banco com senha, dumps, logs ou arquivos gerados pelo ambiente Manus. As regras de ignore já excluem `.project-config.json`, arquivos `.env` e logs. Caso uma credencial seja exposta, revogue-a imediatamente no provedor e gere outra; não basta apenas apagar o arquivo no commit mais recente.

## Referências

[1]: https://firebase.google.com/docs/admin/setup "Firebase Admin SDK setup"

[2]: https://firebase.google.com/docs/auth/admin/verify-id-tokens "Firebase Authentication: verify ID tokens"

[3]: https://firebase.google.com/docs/firestore/manage-data/add-data "Cloud Firestore: add and update data"
