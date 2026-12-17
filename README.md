# Pulse: CRM e máquina de demanda para imobiliárias

Sistema open source de growth para imobiliária: capta o lead em qualquer canal, entende o que ele quer, entrega ao corretor certo em segundos e mede o funil do anúncio até a venda.

Nasceu num projeto real de aquisição e geração de demanda para uma imobiliária de médio porte, rodou em produção e foi limpo para virar base aberta. Nenhum dado de cliente, lead ou corretor vem junto.

## O que ele faz

**Captação e rastreamento**
- Entrada única de leads (`lead-intake`): formulário do site, landing pages, Meta Lead Ads (webhook) e WhatsApp
- Script de captura para colar em qualquer site, com UTM e código do imóvel
- Pixel da Meta e Conversions API (`meta-send-conversion`) para devolver o evento de qualificação e de venda às campanhas
- Sincronização de campanhas da Meta e tags de campanha por lead
- Feed de catálogo de imóveis para anúncios dinâmicos da Meta

**Distribuição e atendimento**
- Roleta de leads com cota diária por corretor, preferências por palavra-chave (bairro, empreendimento, campanha) e prioridade
- SLA da primeira mensagem: lead sem contato volta ao pool e vai para outro corretor
- Caixa de WhatsApp integrada via Z-API, com resolução de números ocultos
- Agenda do corretor, tarefas e mensagens agendadas
- Notificação push (PWA) e aviso no WhatsApp do corretor

**Inteligência**
- IA que lê a conversa (texto, áudio e imagem) e preenche tipo de negócio, faixa de preço, bairro, código do imóvel e resumo
- Assistente de imóveis para o corretor, que consulta o estoque
- Painéis de métricas, relatórios, funil de vendas, snapshot mensal e gamificação do time

**Integração opcional com o CRM Imoview**: imóveis, corretores, leads, status e atividades sincronizados nos dois sentidos. Se você usa outro CRM, as funções `imoview-*` servem de modelo.

## Stack

React 18 + Vite + TypeScript, Tailwind e shadcn/ui, TanStack Query, Supabase (Postgres com RLS, Auth, Storage, Edge Functions em Deno, pg_cron, pg_net e Vault).

## Como subir

1. Crie um projeto no [Supabase](https://supabase.com) e instale a CLI.
2. Clone e configure:
   ```sh
   git clone https://github.com/estrategistaemgrowth/crm-imobiliario-growth.git
   cd crm-imobiliario-growth
   cp .env.example .env        # preencha URL e chave do seu projeto e a sua marca
   npm install
   ```
3. Banco e funções:
   ```sh
   supabase link --project-ref SEU-PROJETO
   supabase db push            # aplica as migrations em supabase/migrations
   supabase functions deploy
   supabase secrets set PUBLIC_SITE_URL=https://crm.suaimobiliaria.com.br BRAND_NAME="Sua Imobiliária"
   ```
   Os demais secrets (Z-API, Meta, Imoview, VAPID, IA) estão listados no fim do `.env.example`.
4. Os gatilhos do banco chamam as Edge Functions lendo dois segredos do Vault. Rode uma vez no SQL Editor:
   ```sql
   select vault.create_secret('https://SEU-PROJETO.supabase.co', 'SUPABASE_URL');
   select vault.create_secret('SUA_CHAVE_ANON_OU_SERVICE', 'SUPABASE_SERVICE_ROLE_KEY');
   ```
   Use a chave anon se as funções chamadas pelos gatilhos estiverem com `verify_jwt = false` (padrão do `supabase/config.toml`); use a service role se preferir proteger essas funções.
5. `npm run dev` e acesse `http://localhost:8080`. Crie sua conta na tela de login e torne-a administradora no SQL Editor:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from auth.users where email = 'voce@suaimobiliaria.com.br';
   ```

Marca, logo, telefones e redes do catálogo público ficam em `src/config/brand.ts` e nas variáveis `VITE_BRAND_*`. Troque `public/images/logo.svg` pela sua logo.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor local |
| `npm run build` | build de produção (PWA) |
| `npm test` | testes (Vitest) |
| `npm run lint` | ESLint |

## Quer isso rodando na sua empresa?

Eu estruturo o comercial de empresas e coloco agentes de IA para trabalhar no time: aquisição, CRM, rastreamento e automação de atendimento.

- Site: [estrategistaemgrowth.com](https://estrategistaemgrowth.com/)
- LinkedIn: [linkedin.com/in/estrategistaemgrowth](https://www.linkedin.com/in/estrategistaemgrowth)
- Instagram: [@estrategistaemgrowth](https://www.instagram.com/estrategistaemgrowth/)

## Licença

MIT. Use, adapte e venda à vontade; só mantenha o aviso de licença.
