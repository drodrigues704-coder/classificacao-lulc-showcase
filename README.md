# Classificação Assistida de Uso e Ocupação do Solo — Vieira do Minho

**Este é um repositório de demonstração (portfólio técnico).** Mostra a
metodologia, os resultados e o processo de validação de um serviço de
classificação de uso e ocupação do solo (LULC) desenvolvido e testado para
o concelho de Vieira do Minho, Portugal. O pipeline de processamento
(scripts, dados de treino, parametrizações) é conhecimento técnico
proprietário e não está incluído aqui — para uma proposta de serviço para
outra área, contactar diretamente.

## O que é

Classificação de uso e ocupação do solo combinando pontos de treino
levantados em campo (RTK), imagens Sentinel-1/2 (Google Earth Engine),
modelos de elevação (DEM/DSM/DTM), nuvens de pontos LiDAR e cartografia
oficial (COSc 2024, DGT), classificados com um Random Forest.

## Classes

| Classe | Descrição |
|---|---|
| Água | Linhas e massas de água |
| Urbano | Zonas edificadas + caminhos não pavimentados |
| Agrícola | Culturas agrícolas |
| Invasoras | Espécies exóticas invasoras (*Acacia dealbata*, *A. melanoxylon*, *Robinia pseudoacacia*) |
| Coníferas | Resinosas (*Pinus pinaster*, *P. sylvestris*, *Cedrus* sp., etc.) |
| Caducifólias | Folhosas caducas não-invasoras (*Quercus robur*, *Q. rubra*, *Castanea sativa*, *Betula celtiberica*, etc.) |
| Eucalipto | *Eucalyptus globulus* (mantido separado — dominante economicamente, distinto espectralmente) |
| Mato/Veg. rasteira | Vegetação arbustiva rasteira |
| Rocha | Afloramentos rochosos |
| Solo nu/pouca veg | Solo exposto ou com vegetação esparsa |

A taxonomia agrupa por **função/estrutura** em vez de espécie, para
maximizar o número de pontos de treino por classe e evitar classes
residuais heterogéneas.

## Metodologia (resumo)

```mermaid
flowchart TB
    RTK["Levantamento RTK em campo<br/>840 pontos · 10 classes"]
    S2["Sentinel-2<br/>bandas · índices · fenologia mensal"]
    S1["Sentinel-1<br/>VV · VH"]
    DEM["DEM / DSM / DTM<br/>relevo · altura de vegetação"]
    LID["LiDAR<br/>estrutura 3D do dossel"]
    COS["COSc 2024<br/>cartografia oficial"]

    TRI["Triagem de pureza espectral<br/>rejeita pixeis mistos"]
    EXT["Extração de features<br/>80 candidatas"]
    POD["Poda por importância de permutação<br/>80 → 46 features"]
    RF["Random Forest"]
    CVE["Validação cruzada em blocos espaciais de 2 km"]
    NEST["Nested CV<br/>avaliação independente"]
    POS["Pós-processamento<br/>água (COSc) · caminhos (OSM)"]
    MAPA["Mapa final<br/>10 m de resolução"]

    RTK --> TRI --> EXT
    S2 --> EXT
    S1 --> EXT
    DEM --> EXT
    LID --> EXT
    COS --> EXT
    EXT --> POD
    POD --> RF
    RF --> CVE
    CVE -->|escolha de hiperparâmetros| RF
    CVE --> NEST
    RF --> POS
    POS --> MAPA
```

1. **Pontos de treino**: levantamento RTK em campo, com triagem de pureza
   espectral (rejeita pontos cuja vizinhança de 3x3 pixeis Sentinel-2 é
   heterogénea — provável pixel misto).
2. **Features**: bandas Sentinel-2 + índices espectrais + fenologia anual
   e mensal + Sentinel-1 (VV/VH) + DEM (elevação/declive/orientação de
   vertente) + altura de vegetação (DSM−DTM) + estrutura 3D do dossel via
   LiDAR (percentis de altura, perfil vertical por camada, intensidade,
   rugosidade) + COSc 2024. Conjunto de features reduzido por importância
   de permutação testada por validação cruzada (não por ranking simples).
3. **Modelo**: Random Forest, hiperparâmetros escolhidos por validação
   cruzada em **blocos espaciais** (não pontos individuais — evita que
   autocorrelação espacial infle a acurácia aparente).
4. **Pós-processamento**: correção de contradições com cartografia oficial
   para água, e agregação de estradões/caminhos não pavimentados a Urbano
   (mesma assinatura espectral que solo nu, resolvido por sobreposição
   vetorial em vez de pedir ao classificador para distinguir).
5. **Avaliação independente**: nested cross-validation espacial — a escolha
   de hiperparâmetros nunca vê os pontos usados para reportar a métrica
   final.

## Resultados

840 pontos de treino, 10 classes, avaliados por validação cruzada em
blocos espaciais e por nested cross-validation.

| | CV normal | Avaliação independente |
|---|---|---|
| Acurácia | 74.5% | 73.6% |
| Kappa | 0.716 | 0.705 |
| F1-macro | 0.756 | 0.746 |

Para contexto: é um resultado sólido para classificação de uso do solo a
10 m de resolução com 10 categorias, obtido com validação mais exigente
do que a habitual — não é, nem se apresenta como, precisão cadastral. O
salto face à versão anterior (f1-macro 0.668) é real, não otimismo novo —
a diferença entre CV normal e avaliação independente ficou ainda mais
pequena que antes (~1pp). Ver "Reforço da classe Agrícola" abaixo.

Desempenho por classe (F1, ordenado pela avaliação independente):

| Classe | F1 (CV) | F1 (independente) |
|---|---|---|
| Água | 0.99 | 0.99 |
| Agrícola | 0.93 | 0.92 |
| Eucalipto | 0.79 | 0.78 |
| Urbano | 0.79 | 0.78 |
| Caducifólias | 0.78 | 0.77 |
| Rocha | 0.70 | 0.69 |
| Mato/Veg. rasteira | 0.67 | 0.67 |
| Coníferas | 0.66 | 0.64 |
| Solo nu/pouca veg | 0.62 | 0.62 |
| Invasoras | 0.64 | 0.61 |

## Exemplo de resultado

![Mapa de classificação de Vieira do Minho](output/mapa_classificacao_definitivo.png)

### Onde o modelo acerta e onde se engana

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="output/grafico_matriz_confusao_escuro.png">
  <img alt="Matriz de confusão da avaliação independente, normalizada por classe real" src="output/grafico_matriz_confusao_claro.png">
</picture>

A diagonal é o recall por classe. As confusões não são aleatórias — têm
explicação física, e é isso que torna o mapa utilizável mesmo com erro:

- **Mato ↔ Solo nu (23%) e Rocha ↔ Solo nu (19%)**: mistura sub-pixel real
  em encostas com vegetação esparsa sobre afloramento; a 10 m, um pixel
  contém genuinamente as duas coisas.
- **Coníferas ↔ Eucalipto (16%) e ↔ Invasoras (12%)**: povoamentos mistos e
  espécies com assinatura espectral e estrutura de copa próximas.
- **Água (100%) e Agrícola (94%)**: classes com fronteira física nítida,
  onde não há ambiguidade a resolver.

### Em que features é que o modelo se apoia

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="output/grafico_importancia_features_escuro.png">
  <img alt="As 15 features mais importantes por importância de permutação, com desvio entre folds" src="output/grafico_importancia_features_claro.png">
</picture>

Três leituras que interessam mais do que o ranking em si:

1. **A estrutura 3D do LiDAR aparece quatro vezes no top 15** — é o que
   separa povoamentos que o espectro sozinho confunde.
2. **A cartografia oficial (COSc) não aparece no top 15.** Entra como
   feature, mas o modelo não está a copiá-la — o mapa é uma classificação
   independente, não uma reprodução da cartografia existente.
3. **As barras de erro são maiores que as próprias importâncias.** Nenhuma
   feature é individualmente robusta entre folds espaciais; a poda de
   80 → 46 features só dá ganho medido quando aplicada em bloco, e é assim
   que está documentada — não como um ranking de features "vencedoras".

## Auditoria metodológica: o processo importa mais do que o número

Este projeto foi sujeito a duas rondas de auditoria técnica externa
independente, cada uma questionando possíveis fontes de otimismo nos
resultados reportados. Em vez de responder só por argumento, cada
suspeita foi testada com reruns reais, e as conclusões — incluindo as que
reduziram a confiança em números já publicados — foram documentadas
abertamente:

- **Seleção de features dentro da avaliação independente**: a poda de
  features tinha sido feita uma vez com o dataset completo, não repetida
  a cada partição da validação. Testado com seleção de features
  totalmente aninhada: o F1-macro honesto desce de 0.715 para **0.683**.
- **Triagem de pureza espectral dos pontos de treino**: remove
  sistematicamente o top 20% mais heterogéneo por classe — um corte
  relativo, não um limiar absoluto. Sem essa triagem, o F1-macro desce
  para **0.672** — a maior fonte de otimismo identificada.
- **Um bug real de codificação** (desencontro entre como o treino e a
  classificação da imagem completa tratavam a ausência de retorno LiDAR
  sobre água) foi identificado e corrigido, com melhoria confirmada por
  medição direta antes/depois.
- Outras verificações (splitter de validação cruzada inconsistente entre
  scripts, sensibilidade ao tamanho dos blocos espaciais, exclusão de
  pontos duvidosos) também documentadas, com o efeito medido em cada uma.

**Caso concreto — corrigir em vez de esconder**: uma inspeção visual
detetou telhados metálicos/reflectores ocasionalmente classificados como
Água (confusão espectral rara mas real — a classe Água nunca tinha visto
um exemplo de contraste desse tipo). Em vez de ignorar por ser uma fração
mínima da área, foram adicionados pontos de treino `Urbano` exatamente
nesses locais. Resultado: os falsos positivos isolados desse tipo caíram
86→42 pixels (-51%) e as manchas isoladas 40→6 (-85%) — melhoria real e
medida diretamente no mapa. Mas o F1-macro reportado desceu (0.715→0.668)
porque a classe Água deixou de ter uma pontuação artificialmente perfeita
(nunca tinha sido testada num caso difícil) e passou a ser avaliada contra
exemplos genuinamente ambíguos. **O mapa ficou melhor; o número ficou mais
baixo e mais honesto — as duas coisas ao mesmo tempo, e é isso que
importa.**

**Segmentação (OBIA) testada, resultado neutro**: uma sugestão externa
propunha classificação por objeto/segmento em vez de pixel a pixel.
Testado de forma barata (valor médio espectral do segmento SNIC + tamanho
do segmento, adicionados como features): efeito nulo (+0.001 no
f1-macro, dentro do ruído) — nem ajuda nem piora. Redundante com a
fenologia e a estrutura LiDAR já usadas, não com o problema de fundo.

**Reforço da classe Agrícola — o maior ganho do projeto até agora.**
Agrícola era a classe mais pequena (24 pontos) e a mais instável entre as
duas avaliações. Sendo uma classe visualmente inequívoca (campo cultivado
identifica-se sem ambiguidade só pelo ortofoto, ao contrário de espécies
florestais), foi reforçada por fotointerpretação direta no GIS, sem
necessidade de visita ao terreno: 65 pontos aprovados após triagem
(antes 24). Resultado: F1 de Agrícola 0.57→0.92, e — mais revelador —
**todas as outras classes melhoraram também**, sem receberem nenhum ponto
novo (ex: Coníferas 0.55→0.64, Solo nu 0.55→0.62). Investigado, não
assumido: a matriz de confusão mostrava antes 3 pontos Agrícola confundidos
com Coníferas, sem explicação espectral óbvia — essa confusão desapareceu
por completo com os novos pontos. Conclusão: com poucos exemplos, Agrícola
não tinha uma região própria bem definida no espaço de features e
"invadia" o território de classes vizinhas para se acomodar, degradando as
fronteiras delas também. Mais dados na classe fraca também limpou as
classes fortes — não é intuitivo, mas está confirmado pela matriz de
confusão, não é coincidência.

**As duas fontes de otimismo continuam medidas, e foram recalculadas com o
modelo atual** (não herdadas da versão anterior):

| Cenário de avaliação | F1-macro | Kappa | Acurácia |
|---|---|---|---|
| Avaliação independente reportada | 0.746 | 0.705 | 73.6% |
| + seleção de features repetida dentro de cada fold | 0.708 | 0.663 | 69.8% |
| + triagem de pureza espectral desativada | 0.718 | 0.673 | 70.6% |

As duas correções valem cerca de 3-4 pontos percentuais cada, medidas
separadamente; o efeito combinado nunca foi testado e pode ser maior do que
qualquer uma delas isolada.

**Intervalo honesto de desempenho esperado em dados novos: ~69-74% de
acurácia / ~0.66-0.70 de kappa** — um intervalo, não um número único
otimizado para parecer melhor.

## Como ler estes números face à literatura publicada

Quem compare os ~74% deste projeto com trabalhos publicados vai encontrar
números mais altos. Vale a pena perceber porquê, porque a maior parte da
diferença não está na qualidade do modelo — está no desenho da avaliação e
na dificuldade da tarefa.

A comparação abaixo é feita contra **um** estudo concreto, lido na íntegra,
em vez de uma média vaga da literatura: **De Luca et al. (2022)**, *Integrated use of
Sentinel-1 and Sentinel-2 data and open-source machine learning algorithms
for land cover mapping in a Mediterranean region* ([European Journal of
Remote Sensing, 55:1, 52-70](https://doi.org/10.1080/22797254.2021.2018667)) —
um trabalho revisto por pares, sobre Monchique, em Portugal, com a mesma
combinação Sentinel-1 + Sentinel-2 + Random Forest. Reporta **F-score de
90.33%**. As diferenças relevantes:

| | De Luca et al. (2022) | Este projeto |
|---|---|---|
| Classes | 7 | 10 |
| Espécies invasoras | não separadas | classe própria |
| Referência (treino) | 950 ROIs 4×4 px, fotointerpretados | 840 pontos RTK medidos no terreno |
| Referência (validação) | 658 ROIs fotointerpretados | os mesmos pontos de campo, em folds espaciais |
| Separação espacial treino/validação | não imposta | blocos de 2 km |

Três consequências concretas:

1. **Mais classes é uma tarefa mais difícil**, não a mesma tarefa com pior
   resultado. Separar Invasoras de Caducifólias, ou Rocha de Solo nu, são
   exatamente as fronteiras que mais erro geram aqui — e que ali não
   existem.
2. **A referência fotointerpretada mede concordância com um
   fotointérprete**, não com o terreno. Onde o intérprete e o classificador
   olham para o mesmo pixel ambíguo com o mesmo critério visual, tendem a
   concordar. Um ponto RTK medido no local discorda precisamente nos casos
   difíceis — é mais exigente por construção.
3. **Sem separação espacial, treino e validação partilham vizinhança.** Os
   ROIs de validação daquele estudo são independentes dos de treino, mas
   estão espalhados pela mesma área sem restrição de distância. Neste
   projeto medimos diretamente quanto vale esse tipo de folga: 3-4 pontos
   percentuais por cada fonte de otimismo removida (ver secção anterior).

Nada disto é crítica ao estudo citado — é a diferença entre responder
*"quão bem o modelo reproduz a interpretação visual na mesma paisagem"* e
*"quão bem generaliza para terreno que nunca viu"*. São perguntas
diferentes, e esta segunda dá sempre números mais baixos.

## Um excerto do método

O pipeline completo não é público, mas a peça que mais condiciona os números
reportados cabe em poucas linhas — e não tem nada de proprietário:

```python
# Blocos espaciais de 2 km. Pontos vizinhos caem SEMPRE no mesmo fold:
# nunca metade no treino e metade no teste.
#
# Sem isto, a autocorrelacao espacial infla a acuracia aparente - o modelo
# e premiado por reconhecer a vizinhanca, nao por generalizar. Num
# levantamento de campo, onde os pontos vem em grupos ao longo de caminhos
# acessiveis, o efeito e grande.
pontos_m = pontos.to_crs("EPSG:32629")            # metrico, para cortar em metros
bloco_x = (pontos_m.geometry.x // TAMANHO_BLOCO_M).astype(int)
bloco_y = (pontos_m.geometry.y // TAMANHO_BLOCO_M).astype(int)
grupos = (bloco_x.astype(str) + "_" + bloco_y.astype(str)).values

cv = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42)
for idx_treino, idx_teste in cv.split(X, y, groups=grupos):
    ...
```

Com a ressalva que também está documentada no projeto: os 2 km foram
escolhidos por heurística, não derivados de um variograma dos resíduos, e o
resultado **não é estável** ao tamanho do bloco (testado de 500 m a 8 km).
Um variograma formal seria o passo correto seguinte, e não foi feito.

## Limitações conhecidas

Rocha/Mato/Solo nu continuam com sobreposição espectral parcial (mistura
sub-pixel real no terreno, não resolvida por mais pontos de treino).
Coníferas/Eucalipto/Caducifólias/Invasoras também se confundem entre si em
menor grau — várias abordagens de fenologia adicional foram testadas e
descartadas por não ajudarem de forma consistente; a estrutura 3D via
LiDAR foi a que teve o maior impacto real.

Os pontos de treino RTK tendem a concentrar-se perto de estradas/caminhos
e terreno acessível — uma limitação física do posicionamento por
satélite sob copa densa ou em encostas íngremes, não uma falha de
metodologia de campo.

## Sobre este repositório

Este é um showcase técnico, não o repositório de produção. O pipeline
completo (scripts de processamento, dados de treino, parametrizações,
scripts de diagnóstico e auditoria) é conhecimento técnico proprietário e
não é disponibilizado aqui. As imagens em `output/` são exemplos do mapa
final de Vieira do Minho.

Para uma proposta de serviço de classificação LULC para outra área,
contactar: Daniel Rodrigues [drodrigues704@gmail.com / 963 240 494]

---

© Daniel Rodrigues. Todos os direitos reservados — condições completas em
[LICENSE.md](LICENSE.md). Este conteúdo é
disponibilizado para fins de demonstração e avaliação de competências —
não inclui licença de uso, reprodução ou exploração comercial da
metodologia, código ou dados subjacentes.
