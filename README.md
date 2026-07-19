# Mega Arena Royale - Retro Space Edition

Jogo de arena 2D desenvolvido em **HTML, CSS e JavaScript puro**, com visual de arcade espacial retrô e diferentes técnicas de Inteligência Artificial aplicadas aos agentes.

O projeto combina comportamento reativo, planejamento de caminhos, adaptação entre partidas, modelagem do jogador, cooperação entre bots e decisões táticas de chefe. Tudo é executado diretamente no navegador, sem frameworks, servidor, instalação de dependências ou etapa de compilação.

## Demonstração online

[Acessar o Mega Arena Royale](https://arenaroyaleia.netlify.app/)

## Sobre o trabalho

Projeto desenvolvido para a disciplina de **Inteligência Artificial** da **Universidade Federal de Ouro Preto (UFOP)**, no Instituto de Ciências Exatas e Aplicadas (ICEA).

**Autores:**

- Carlos Gabriel de Oliveira Frazão;
- Patrick Peres Nicolini;
- Luan Ferreira Machado.

**Professor:** Talles Henrique de Medeiros.

## Principais recursos

- Arena 2D renderizada com Canvas;
- visual espacial retrô criado apenas com CSS e Canvas;
- partidas nos modos Solo, Duplas e Titã;
- quatro níveis de dificuldade;
- zona segura que diminui durante a partida;
- sistema de vida, escudo, armas, itens e habilidades;
- arsenal com melhorias e skins;
- passe de batalha, missões e recompensas;
- progressão armazenada no navegador;
- painel de telemetria da IA em tempo real;
- versão modular e versão standalone do jogo;
- funcionamento offline, sem bibliotecas ou arquivos externos.

## Modos de jogo

| Modo | Descrição |
| --- | --- |
| **Solo** | O jogador enfrenta nove agentes controlados pela IA. |
| **Duplas** | Os bots formam equipes, compartilham informações e recebem papéis de combate. |
| **Titã** | O jogador enfrenta um chefe que utiliza Minimax com poda alfa-beta para escolher ações táticas. |

## Níveis de dificuldade

| Nível | Perfil |
| --- | --- |
| **Recruta** | Comportamento mais tolerante e decisões mais lentas. |
| **Operador** | Configuração equilibrada. |
| **Veterano** | Agentes mais agressivos. |
| **Elite** | Mira, movimentação e tomada de decisão mais rápidas. |

## Sistemas de Inteligência Artificial

### Máquina de estados finitos

Cada bot mantém um estado comportamental e reavalia suas decisões em intervalos definidos pela dificuldade. Isso reduz mudanças aleatórias e deixa as ações mais coerentes.

| Estado | Comportamento |
| --- | --- |
| `WANDER` | Explora a arena por pontos de patrulha. |
| `ATTACK` | Ataca, recua, circula ou flanqueia o alvo. |
| `FLEE` | Afasta-se do inimigo quando está com pouca vida. |
| `SEARCH` | Investiga a última posição conhecida do alvo. |
| `SEEK_ITEM` | Procura vida, escudo, arma ou velocidade. |
| `RETURN_ZONE` | Retorna à área segura quando está fora ou próximo da borda. |

A prioridade geral das decisões é: retornar à zona segura, fugir em situação crítica, buscar itens necessários, atacar alvos visíveis, procurar a última posição conhecida e explorar.

### Linha de visão

Antes de disparar, o agente verifica se há um caminho visual livre até o alvo. As paredes bloqueiam a percepção e os ataques, fazendo com que o bot precise se reposicionar ou investigar a última posição conhecida.

### Mira preditiva

A mira considera a posição e a velocidade observada do alvo, a velocidade do projétil e o fator de antecipação do genoma do bot. O modelo do jogador também pode deslocar lateralmente o ponto previsto de acordo com o padrão predominante de esquiva.

### Navegação com busca A\*

A arena é convertida em uma grade de células de 50 pixels. O algoritmo A\* permite que os bots contornem obstáculos para alcançar alvos, itens, posições conhecidas e a zona segura.

A implementação inclui:

- movimento em oito direções;
- heurística octil;
- proteção contra diagonais que atravessam cantos bloqueados;
- busca da célula livre mais próxima;
- limite de iterações para proteger o loop principal;
- replanejamento quando o objetivo muda;
- suavização do caminho por linha de visão.

### Algoritmo genético

Cada agente recebe um genoma com parâmetros que influenciam distância de combate, fuga, alcance, intervalo entre disparos, precisão, antecipação, agressividade, procura de itens, flanqueamento e persistência de busca.

Ao final da partida, os bots são avaliados por uma função de fitness baseada em:

- dano causado;
- eliminações;
- itens coletados;
- tempo de sobrevivência;
- precisão dos disparos.

Os 30% melhores indivíduos formam a elite. A próxima população é criada por preservação dos melhores genomas, cruzamento aritmético e mutação probabilística. Os valores são normalizados para manter o equilíbrio da jogabilidade.

### Modelagem online do jogador

Durante a partida, o sistema observa padrões sem interromper o loop principal. O modelo registra:

- distância média mantida dos inimigos;
- direção e velocidade recentes;
- tendência de se aproximar de caixas;
- direção predominante das esquivas.

Essas informações são utilizadas principalmente pela mira preditiva e são preservadas para partidas posteriores.

### Coordenação multiagente

Os agentes da mesma equipe utilizam um quadro compartilhado, o `TeamBlackboard`, para registrar alvo, última posição conhecida, instante da observação e papéis dos integrantes.

Os papéis disponíveis são:

- **supressor:** mantém pressão e linha de tiro;
- **flanqueador:** busca posições laterais em relação ao alvo;
- **batedor:** explora e atualiza informações compartilhadas;
- **independente:** utilizado quando há apenas um agente no time.

Também existe um comportamento de separação para reduzir o empilhamento de aliados no mesmo ponto.

### Minimax com poda alfa-beta

No modo Titã, o chefe utiliza Minimax em decisões táticas discretas. O algoritmo avalia respostas prováveis do jogador e escolhe entre:

- `PRESSURE`: avançar e manter pressão;
- `BARRAGE`: atacar à distância com disparos de área;
- `CHARGE`: avançar para um ataque direto;
- `RETREAT`: recuar quando a situação é desfavorável.

A poda alfa-beta evita avaliar ramos que não podem melhorar a decisão atual, reduzindo o custo computacional.

## Painel de demonstração da IA

Durante a partida, o painel lateral apresenta informações que ajudam a observar e explicar os algoritmos:

- geração genética atual;
- bot selecionado, estado e fitness;
- distribuição dos estados da máquina de estados;
- distância preferida e padrão de esquiva do jogador;
- caminhos calculados pelo A\*;
- linha de visão;
- estados dos bots;
- ponto da mira preditiva;
- ação selecionada pelo Titã.

Clique em um bot na arena para inspecioná-lo individualmente.

## Controles

| Comando | Ação |
| --- | --- |
| `W`, `A`, `S`, `D` | Movimentar o jogador. |
| Mouse | Mirar. |
| Clique esquerdo | Atirar e selecionar um bot para inspeção. |
| `Espaço` | Executar esquiva. |
| `1` | Usar a espada, quando desbloqueada. |
| `2` | Usar a granada, quando desbloqueada. |
| `3` | Usar a basuca, quando disponível. |
| `Esc` | Pausar ou continuar a partida. |
| `I` | Mostrar ou ocultar o painel de IA. |

> Para a experiência completa de gameplay, recomenda-se um computador com teclado e mouse. As telas e os menus possuem ajustes responsivos para diferentes resoluções.

## Como executar

### Opção 1 - versão modular

1. Baixe ou extraia o projeto.
2. Abra a pasta `mega-arena-royale-retro-html`.
3. Execute o arquivo `index.html` em um navegador moderno.

### Opção 2 - versão standalone

Abra diretamente o arquivo:

```text
jogodetiro-standalone.html
```

Essa versão concentra o jogo em um único arquivo HTML.

### Servidor local opcional

Embora não seja obrigatório, o projeto também pode ser executado por um servidor local:

```bash
python -m http.server 8000
```

Depois, acesse `http://localhost:8000` no navegador.

## Estrutura do projeto

```text
mega-arena-royale-retro-html/
├── index.html
├── jogodetiro-standalone.html
├── styles.css
├── css/
│   ├── tokens.css
│   ├── base.css
│   ├── effects.css
│   ├── components.css
│   ├── screens.css
│   ├── game-ui.css
│   └── responsive.css
├── js/
│   ├── config.js
│   ├── save.js
│   ├── entities.js
│   ├── ai.js
│   ├── ui-effects.js
│   └── game.js
├── tests/
│   └── ai-smoke.test.js
├── RELATORIO_IMPLEMENTACAO.md
└── VALIDACAO.md
```

## Responsabilidade dos arquivos

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Estrutura das telas, menus, HUD e elementos principais. |
| `css/tokens.css` | Cores, tipografia, sombras e variáveis globais. |
| `css/base.css` | Reset, elementos básicos, Canvas e acessibilidade. |
| `css/effects.css` | Estrelas, planetas, scanlines, brilho e animações. |
| `css/components.css` | Botões, campos, indicadores e componentes reutilizáveis. |
| `css/screens.css` | Menu principal, arsenal, passe, informações e resultados. |
| `css/game-ui.css` | HUD, painel da IA, habilidades e notificações. |
| `css/responsive.css` | Ajustes para notebook, tablet e celular. |
| `js/config.js` | Arena, paredes, itens, dificuldades, projéteis e regras gerais. |
| `js/entities.js` | Jogador, bots, itens, tiros e demais entidades. |
| `js/ai.js` | FSM, A\*, linha de visão, mira, evolução, coordenação e Minimax. |
| `js/game.js` | Loop principal, combate, movimentação, renderização e modos. |
| `js/save.js` | Persistência do progresso e dos dados da IA. |
| `js/ui-effects.js` | Efeitos visuais complementares da interface. |
| `tests/ai-smoke.test.js` | Testes funcionais dos principais algoritmos. |

## Fluxo de carregamento

```mermaid
flowchart LR
    A[index.html] --> B[config.js]
    B --> C[save.js]
    C --> D[entities.js]
    D --> E[ai.js]
    E --> F[ui-effects.js]
    F --> G[game.js]
    G --> H[Canvas 2D]
    G --> I[Interface e HUD]
    C --> J[(localStorage)]
    E --> J
```

Os arquivos JavaScript são carregados como scripts clássicos com o atributo `defer`, preservando a execução direta pelo navegador.

## Persistência

O progresso é salvo no `localStorage` do navegador.

| Chave | Conteúdo |
| --- | --- |
| `mar_save_v2` | Moedas, diamantes, arsenal, skins, passe, missões, estatísticas e nível do Titã. |
| `mar_ai_population_v2` | Geração, população genética, melhor fitness e modelo do jogador. |

O sistema também migra dados das chaves legadas:

```text
br_moedas
br_diamantes
br_inventario
br_nivel_chefe
br_passe
```

O botão **Reiniciar progresso** remove os dados atuais, a evolução da IA e os registros legados.

## Validação e testes

O projeto não exige Node.js para jogar. Ele é necessário apenas para executar as verificações de sintaxe e os testes automatizados.

### Verificação de sintaxe

```bash
node --check js/config.js
node --check js/save.js
node --check js/entities.js
node --check js/ai.js
node --check js/ui-effects.js
node --check js/game.js
```

### Testes funcionais da IA

```bash
node tests/ai-smoke.test.js
```

Os testes verificam:

- geração de caminho com A\* ao redor de obstáculos;
- bloqueio correto da linha de visão;
- antecipação e deslocamento lateral da mira preditiva;
- escolha de uma ação válida pelo Minimax;
- evolução e persistência da população genética.

Resultado da validação do pacote:

```text
AI smoke tests: OK
pathNodes: 3
bossAction: BARRAGE
minimaxNodes: 4
generation: 2
bestFitness: 721
```

Além dos testes automatizados, foram realizados testes dos modos Solo, Duplas e Titã, integração entre os módulos e execução completa no navegador.

## Tecnologias utilizadas

- HTML5;
- CSS3;
- JavaScript;
- Canvas 2D;
- Web Storage API (`localStorage`);
- Node.js apenas para validação e testes.

## Uso de Inteligência Artificial Generativa

Ferramentas de IA generativa foram utilizadas como apoio na organização da arquitetura, revisão técnica, elaboração de trechos em HTML, CSS e JavaScript, documentação e revisão textual. Todas as sugestões foram analisadas, modificadas, testadas e integradas manualmente pelos autores.

As decisões de arquitetura, balanceamento, integração dos algoritmos, persistência, painel de visualização, testes e redação final permaneceram sob responsabilidade da equipe.

## Possíveis evoluções

- executar várias partidas automatizadas para coleta de dados;
- comparar estatisticamente gerações e níveis de dificuldade;
- registrar métricas individuais de cada técnica de IA;
- adicionar novos mapas e configurações de obstáculos;
- ampliar as ações táticas do Titã;
- criar novos papéis para a coordenação multiagente;
- melhorar a adaptação do modelo online do jogador.