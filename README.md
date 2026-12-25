# Hora Marcada

Despertador e agenda num app só, para Android. É o V2 do Alvorada (que era em Kotlin), refeito em React Native com Expo.

- **Despertadores** com até 3 horários no dia, que aparecem como um só.
- **Repetição avançada:** dias da semana, a cada N semanas, dias do mês, "a 2ª terça do mês" ou uma data única.
- **Eventos na agenda**, com despertador opcional no início e no fim.
- **Sons próprios:** baixe um áudio de um link e recorte só o trecho que interessa.
- **Sonecas inteligentes:** se a soneca cairia em cima do próximo horário, o próximo horário assume.
- Pastas, backup e um diagnóstico que diz se o despertador vai tocar mesmo.

---

## Sumário

- [Como usar o app](#como-usar-o-app)
- [Como funciona por dentro](#como-funciona-por-dentro)
- [Rodando o projeto](#rodando-o-projeto)
- [Gerando o APK](#gerando-o-apk)
- [Estrutura de pastas](#estrutura-de-pastas)

---

## Como usar o app

### Instalar no celular

1. Baixe o APK mais recente (`hora-marcada-XYZ.apk`) e copie para o celular, pelo Google Drive por exemplo.
2. Abra o arquivo no celular. Na primeira vez, o Android pede para permitir a instalação de apps dessa origem: permita.
3. Uma versão nova instala por cima da antiga, sem perder os dados.

<details>
<summary>Vindo do Die Tempus (o nome antigo do app)?</summary>

O Hora Marcada tem outro ID de pacote, então o Android o trata como um app novo: ele instala ao lado do Die Tempus, e não por cima. Para levar tudo:

1. No Die Tempus: **Ajustes → Backup → Exportar**.
2. No gerenciador de arquivos, copie os sons de `Music/DieTempus` para `Music/HoraMarcada`.
3. No Hora Marcada: **Ajustes → Backup → Restaurar** e escolha o arquivo exportado. Os sons são reencontrados pelo nome.
4. Confira os despertadores e desinstale o Die Tempus, para os dois não tocarem juntos.
</details>

### Primeiro uso: deixe o despertador pronto para tocar

O Android tem várias travas que podem calar um despertador. Abra **Ajustes** (a engrenagem no topo) e, em **"O despertador vai tocar?"**, resolva tudo o que aparecer pendente:

| Item | Por quê |
| --- | --- |
| Alarme exato | Sem ele, o Android pode atrasar o toque em vários minutos. |
| Notificações | É a notificação que abre a tela do alarme e traz os botões. |
| Tela cheia sobre o bloqueio | Para a tela de alarme aparecer com o celular bloqueado. |
| Canal "Despertadores tocando" | Se esse canal estiver silenciado, o alarme não aparece. |
| Volume de alarme | No zero, o alarme toca mudo. |
| Bateria sem restrição | Alguns fabricantes matam o app em segundo plano. |

Cada item tem um botão que leva direto à tela certa do Android. Depois, toque em **"Testar em 10 s"**, bloqueie o celular e espere: o alarme tem que tocar.

Enquanto houver um item crítico pendente, um aviso aparece no topo da lista de despertadores.

### Criar um despertador

```mermaid
flowchart LR
    A["Botão ⏰+"] --> B["Horário na roleta"]
    B --> C["Repetição"]
    C --> D["Pasta, som, volume e sonecas"]
    D --> E["💾 Salvar"]
```

- **Nome:** fica no cabeçalho, ao lado do botão de voltar. Toque e digite.
- **Horários (a roleta):**
  - toque no horário do centro para mudar;
  - arraste para o lado para ver os outros;
  - o **relógio com +** no canto adiciona um horário (até 3);
  - o **X** apaga o horário do centro.
- **Repetição:** abre um modal com o tipo e os detalhes. Embaixo aparece quando é o próximo toque, ou um aviso se do jeito escolhido ele nunca tocaria.
- **Pasta:** escolha uma, crie uma nova ou toque na selecionada para deixar sem pasta.
- **Som, volume, volume gradual e vibração.**
- **Tempo entre sonecas** (1 a 60 min) e **número de sonecas** (0 a 10).
- **Na agenda:** se ligado, o despertador ocupa um bloco de tempo na agenda em vez de só um marcador.

### A lista de despertadores

- O **próximo horário a tocar** de cada despertador brilha e fica sublinhado.
- O **switch** liga e desliga. Ao desligar, o app pergunta:
  - **Só a próxima:** pula só o próximo toque e depois volta sozinho. Dá para desfazer pela própria lista.
  - **Desligar totalmente:** fica desligado até você religar.
- Uma **soneca em curso** aparece no card ("Soneca até 06:45"), com um botão para cancelar.
- Um despertador de **data única** se apaga sozinho depois de tocar pela última vez.
- Eventos com despertador aparecem na lista junto dos outros, na pasta deles, com um pequeno ícone de agenda.

### Quando o despertador toca

A tela de alarme abre por cima de tudo, mesmo com o celular bloqueado.

- **Soneca:** o botão diz o que vai acontecer:
  - "Soneca 5 min · restam 2": uma soneca normal;
  - "Soneca até 06:40": o próximo horário do despertador vem antes do fim da soneca e assume o lugar dela;
  - sem botão: as sonecas acabaram.
- **Desligar:** cala o alarme.
- **Dois despertadores no mesmo momento** se juntam numa tela só ("Acordar + Remédio"). Desligar cala os dois, e Soneca adia cada um com a configuração dele.
- Se ninguém tocar em nada, o alarme silencia sozinho depois de 5 minutos.

### Agenda e eventos

- A aba **Agenda** mostra o dia, ou a semana, com eventos e despertadores.
- O botão **📅+** cria um evento:
  - título no cabeçalho;
  - horário de início na roleta;
  - duração num slider de 15 em 15 min, até 12 h;
  - repetição e pasta, como no despertador;
  - cor e notas.
- Em **Despertador**, ligue **Início** e/ou **Fim** para tocar nesses momentos. As opções de som e soneca aparecem logo abaixo.

### Sons próprios

Em qualquer escolha de som, abra a **biblioteca de sons**:

1. **Baixar de um link:** cole um link do YouTube ou o endereço direto de um arquivo de áudio.
2. **Recortar:** escolha o começo e o fim na forma de onda, ouça o trecho em loop e salve. O original fica guardado, para recortar de novo depois.

Os sons ficam em `Music/HoraMarcada` no celular. Se um arquivo escolhido sumir, o card avisa, e o alarme toca o som padrão em vez de ficar mudo.

### Pastas e backup

- Em **Ajustes → Pastas**: crie, renomeie e apague pastas. Apagar uma pasta não apaga o que está nela; os itens vão para "Sem pasta".
- Em **Ajustes → Backup**:
  - **Exportar** gera um JSON com pastas, eventos e despertadores;
  - **Restaurar** troca tudo pelo conteúdo do arquivo.
  - Os sons não vão no JSON, porque são arquivos. Copie a pasta `Music/HoraMarcada` à parte. Na restauração, o app reencontra cada som pelo nome.

---

## Como funciona por dentro

O app tem duas metades:

- **JS (React Native):** todas as telas, o banco de dados (SQLite) e as regras de edição.
- **Motor nativo (Kotlin):** agenda e toca os alarmes, porque o despertador precisa tocar com o app fechado, depois de reiniciar e em modo de economia de bateria. Nessas horas, o JS não está rodando.

```mermaid
flowchart LR
    subgraph JS["App (React Native)"]
        UI["Telas"] --> DB[("SQLite")]
        DB --> SNAP["Retrato dos despertadores"]
    end
    subgraph NATIVO["Motor (Kotlin)"]
        STORE[("Retrato salvo")] --> SCHED["AlarmManager.setAlarmClock"]
        SCHED --> RING["Serviço que toca + tela de alarme"]
    end
    SNAP -- "syncAlarms() após toda escrita" --> STORE
    RING -- "fila de mudanças (consumeChanges)" --> DB
```

- **O nativo nunca abre o banco do app.** Abrir o mesmo arquivo SQLite por duas bibliotecas no mesmo processo é uma receita conhecida de corromper o banco. Por isso:
  - depois de toda escrita, o JS manda um **retrato** de todos os despertadores, e o motor reagenda tudo a partir dele;
  - o que o motor decide sozinho (apagar um despertador de data única que já tocou) entra numa fila, que o JS aplica no banco quando o app abre.
- **Quem manda em "quando toca" é o Kotlin.** O JS tem uma cópia das mesmas regras só para desenhar a agenda e mostrar "toca amanhã às 6:30". Um arquivo de casos compartilhados ([shared/](shared/)) roda nos testes dos dois lados para as contas nunca divergirem.

### Um toque, do agendamento ao desligar

```mermaid
sequenceDiagram
    participant AM as AlarmManager (Android)
    participant R as AlarmReceiver
    participant S as AlarmService
    participant T as Tela de alarme
    AM->>R: chegou a hora
    R->>S: dispara o toque
    S->>S: entra na sessão de toque<br/>(junta com o que já estiver tocando)
    S->>AM: agenda o próximo horário deste despertador
    S->>T: abre sobre o bloqueio, som em loop
    alt Desligar
        T->>S: desliga todos da sessão
    else Soneca
        T->>S: decide a soneca de cada um
        S->>AM: agenda a soneca (ou deixa o próximo horário assumir)
    else 5 minutos sem resposta
        S->>S: silencia sozinho
    end
```

### A regra da soneca

```mermaid
flowchart TD
    A["Tocou em Soneca"] --> B{"Ainda tem soneca?"}
    B -- não --> X["Desliga este despertador"]
    B -- sim --> C["fim = agora + tempo de soneca"]
    C --> D{"O próximo horário deste despertador<br/>vem antes de fim + 2 min?"}
    D -- sim --> Y["Não agenda soneca:<br/>o próximo horário assume<br/>(botão mostra 'Soneca até 06:40')"]
    D -- não --> Z["Agenda a soneca para o fim"]
```

A mesma regra vale ao reiniciar o celular: uma soneca guardada que o próximo horário já assumiu é descartada.

---

## Rodando o projeto

Requisitos: Node LTS e uma conta Expo (só para os builds). **Não precisa de Android Studio.**

```bash
npm install
```

### Ver as telas no navegador

Para mexer no visual ou tirar prints, o app roda no navegador com dados de exemplo:

```bash
npm run web
```

Abra http://localhost:8081. O motor de alarme não existe na web, então nada toca, mas todas as telas funcionam e recarregam sozinhas a cada mudança no código.

<details>
<summary>Por que um script próprio em vez de <code>expo start --web</code></summary>

O SQLite na web roda num worker e precisa de `SharedArrayBuffer`, que o navegador só libera com os cabeçalhos `Cross-Origin-Opener-Policy` e `Cross-Origin-Embedder-Policy`. O servidor de desenvolvimento do Expo não os põe na página. Por isso [scripts/web.mjs](scripts/web.mjs) sobe o Metro na porta 8082, atrás de um proxy na 8081 que acrescenta os cabeçalhos. Os dados de exemplo ([src/dev/demoData.ts](src/dev/demoData.ts)) só entram no bundle da web.
</details>

### Verificações

Rode antes de dar algo por pronto:

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint, inclusive as regras do React Compiler
npm test            # Jest
```

Os testes do motor em Kotlin (JUnit) ficam em `modules/hora-native/android/src/test`. O build do EAS não os roda. Para rodar localmente é preciso um JDK 17 e o Android SDK: gere o `android/` com `npx expo prebuild -p android --no-install`, rode `gradlew :hora-native:testDebugUnitTest` e apague o `android/` depois, porque ele é gerado e nunca vai para o Git.

### Banco de dados

O schema está em [src/db/schema.ts](src/db/schema.ts). Depois de mudá-lo:

```bash
npm run db:generate
```

Confira o SQL gerado em [drizzle/](drizzle/) antes de seguir: o drizzle-kit às vezes recria uma tabela inteira, ou esquece um `ON DELETE`, quando um `ALTER TABLE` bastaria. As migrações rodam sozinhas quando o app abre.

---

## Gerando o APK

```bash
npm run release
```

O script:

1. sobe a versão (`0.1.2` → `0.1.3`) e o `versionCode`;
2. roda o build no EAS;
3. salva o APK em `builds/hora-marcada-013.apk`.

Se o build falhar, a versão volta ao que era.

```mermaid
flowchart TD
    A["npm run release"] --> B["Sobe a versão"]
    B --> C["EAS calcula o fingerprint nativo"]
    C --> D{"Já existe build com<br/>o mesmo fingerprint?"}
    D -- sim --> E["Build rápida (repack)<br/>só troca o JS: poucos minutos"]
    D -- não --> F["Build completa<br/>recompila o nativo"]
    E --> G["builds/hora-marcada-XYZ.apk"]
    F --> G
```

O workflow decide sozinho entre as duas builds:

- **Rápida:** quando só mudou código JS ou TS: telas, regras, textos.
- **Completa:** quando mudou algo nativo:
  - código Kotlin em `modules/`;
  - uma dependência com código nativo;
  - um config plugin;
  - a config do Expo no `app.json` (exceto versão).

Para forçar a completa: `npm run release -- --full`.

---

## Estrutura de pastas

```
src/
  app/                 telas (Expo Router: cada arquivo é uma rota)
    (tabs)/            Despertadores e Agenda
    alarm/[id].tsx     editor de despertador
    event/[id].tsx     editor de evento
    audio/             biblioteca de sons e recorte
    settings.tsx       diagnóstico, backup, pastas
  components/          peças de interface reaproveitadas
  core/                regras puras: recorrência, próximo toque, agenda
  db/                  schema, repositório e backup
  engine/              ponte com o motor nativo
  dev/                 dados de exemplo (só na web)
modules/hora-native/ motor nativo em Kotlin
  alarm/               agendar, tocar, tela de alarme, reboot
  core/                recorrência, próximo toque, regras de soneca
  audio/               baixar, recortar, forma de onda
  diagnostics/         as verificações do "vai tocar?"
shared/                casos de teste usados pelo Jest e pelo JUnit
drizzle/               migrações do banco
scripts/               release (APK) e servidor web
```

O plano completo do V2, com decisões e o que ficou de fora, está em [PLANO.md](PLANO.md).
