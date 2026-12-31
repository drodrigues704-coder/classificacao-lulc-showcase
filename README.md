# Classificação assistida de uso e ocupação do solo em Vieira do Minho

**Este é um repositório de demonstração (portfólio técnico).** Mostra a
metodologia, os resultados e o processo de validação de um serviço de
classificação de uso e ocupação do solo (LULC) desenvolvido e testado para o
concelho de Vieira do Minho, Portugal. Os scripts e as parametrizações do
pipeline são conhecimento técnico proprietário. Não estão incluídos aqui. Os
pontos de treino aparecem no mapa interativo, com a localização e a classe de
cada um. O contacto para propostas noutras áreas está no fim da
página.

## Mapa interativo

A classificação pode ser explorada no browser, sem instalar nada, em
[drodrigues704-coder.github.io/classificacao-lulc-showcase](https://drodrigues704-coder.github.io/classificacao-lulc-showcase/).
Permite comparar o mapa com a imagem de satélite ou com o Sentinel-2 de 2025.
Para cada classe mostra a área no concelho e o F1 da avaliação independente.
Também tem os 427 pontos levantados no terreno com RTK.

## O que é

Uma classificação de uso e ocupação do solo que junta pontos de treino
(levantados com RTK em campo ou marcados no GIS), áreas de treino em polígono
desenhadas sobre o ortofoto, imagens Sentinel-1/2
(Google Earth Engine), modelos de elevação (DEM/DSM/DTM), nuvens de pontos
LiDAR e cartografia oficial (COSc 2024, DGT). O classificador é um Random
Forest.

## Classes

| Classe | Descrição |
|---|---|
| Água | Linhas e massas de água |
| Urbano | Zonas edificadas + caminhos não pavimentados |
| Agrícola | Culturas agrícolas |
| Invasoras | Espécies exóticas invasoras (*Acacia dealbata*, *A. melanoxylon*, *Robinia pseudoacacia*) |
| Coníferas | Resinosas (*Pinus pinaster*, *P. sylvestris*, *Cedrus* sp., etc.) |
| Caducifólias | Folhosas caducas não-invasoras (*Quercus robur*, *Q. rubra*, *Castanea sativa*, *Betula celtiberica*, etc.) |
| Eucalipto | *Eucalyptus globulus* (classe própria, por ser dominante economicamente e distinto espectralmente) |
| Mato/Veg. rasteira | Vegetação arbustiva rasteira |
| Rocha | Afloramentos rochosos |
| Solo nu/pouca veg | Solo exposto ou com vegetação esparsa |

As classes agrupam espécies por função/estrutura. Assim há mais pontos de
treino em cada uma e não sobram classes residuais heterogéneas.

## Metodologia (resumo)

```mermaid
flowchart TB
    RTK["Pontos de treino (RTK e GIS)<br/>799 pontos · 10 classes"]
    POL["Áreas de treino em polígono<br/>554 polígonos · até 10 pixeis cada"]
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
    POL --> EXT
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

1. **Pontos e áreas de treino**: 427 dos 799 pontos têm levantamento RTK em
   campo. Os outros 372 foram marcados à mão no GIS. Todos passam por triagem
   de pureza espectral (rejeita pontos cuja vizinhança de 3x3 pixeis
   Sentinel-2 é heterogénea, sinal provável de pixel misto). Juntam-se 554
   polígonos desenhados sobre o ortofoto com a grelha de 10 m por cima, com
   até 10 pixeis de cada um no treino. As métricas usam só os pontos.
2. **Features**: bandas Sentinel-2 + índices espectrais + fenologia anual e
   mensal + Sentinel-1 (VV/VH) + DEM (elevação/declive/orientação de
   vertente) + altura de vegetação (DSM−DTM) + estrutura 3D do dossel via
   LiDAR (percentis de altura, perfil vertical por camada, intensidade,
   rugosidade) + COSc 2024. Conjunto de features reduzido por importância de
   permutação, com o ganho confirmado por validação cruzada.
3. **Modelo**: Random Forest, hiperparâmetros escolhidos por validação cruzada
   em **blocos espaciais** e não em pontos individuais, para a autocorrelação
   espacial não inflacionar a acurácia aparente.
4. **Pós-processamento**: correção de contradições com cartografia oficial
   para água, e agregação de estradões/caminhos não pavimentados a Urbano.
   Estes caminhos têm a mesma assinatura espectral que solo nu, por isso
   resolvem-se por sobreposição vetorial e não no classificador.
5. **Avaliação independente**: nested cross-validation espacial. A escolha de
   hiperparâmetros nunca vê os pontos usados na métrica final. Os pixeis de
   polígonos do bloco de teste também nunca entram no treino.

## Resultados

799 pontos e 554 áreas de treino em polígono, 10 classes. A avaliação é feita
nos pontos, por validação cruzada em blocos espaciais e por nested
cross-validation.

| | CV normal | Avaliação independente |
|---|---|---|
| Acurácia | 78.0% | 78.2% |
| Kappa | 0.754 | 0.756 |
| F1-macro | 0.793 | 0.796 |

O mapa tem 10 m de resolução e 10 categorias. Não tem precisão cadastral. O
modelo anterior, só com pontos, tinha F1-macro 0.746 na avaliação
independente. A subida vem das áreas de treino em polígono, descritas mais
abaixo. A CV normal e a avaliação independente diferem menos de 1pp.

Desempenho por classe (F1, ordenado pela avaliação independente):

| Classe | F1 (CV) | F1 (independente) |
|---|---|---|
| Água | 1.00 | 1.00 |
| Agrícola | 0.93 | 0.93 |
| Urbano | 0.90 | 0.91 |
| Eucalipto | 0.80 | 0.80 |
| Caducifólias | 0.78 | 0.80 |
| Rocha | 0.75 | 0.75 |
| Mato/Veg. rasteira | 0.75 | 0.75 |
| Invasoras | 0.68 | 0.68 |
| Solo nu/pouca veg | 0.68 | 0.68 |
| Coníferas | 0.65 | 0.65 |

## Exemplo de resultado

![Mapa de classificação de Vieira do Minho](output/mapa_classificacao_definitivo.png)

### Onde o modelo acerta e onde se engana

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="output/grafico_matriz_confusao_escuro.png">
  <img alt="Matriz de confusão da avaliação independente, normalizada por classe real" src="output/grafico_matriz_confusao_claro.png">
</picture>

A diagonal é o recall por classe. As principais confusões têm explicação
física:

- **Mato ↔ Solo nu (20%) e Rocha ↔ Solo nu (19%)**: mistura sub-pixel real em
  encostas com vegetação esparsa sobre afloramento; a 10 m, um pixel contém as
  duas coisas.
- **Coníferas ↔ Eucalipto (15%) e ↔ Caducifólias (12%)**: povoamentos mistos
  e espécies com assinatura espectral e estrutura de copa próximas.
- **Água (100%), Urbano (98%) e Agrícola (92%)**: classes com fronteira física
  nítida.

### Em que features é que o modelo se apoia

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="output/grafico_importancia_features_escuro.png">
  <img alt="As 15 features mais importantes por importância de permutação, com desvio entre folds" src="output/grafico_importancia_features_claro.png">
</picture>

O que se tira do gráfico:

1. **A estrutura 3D do LiDAR aparece cinco vezes no top 15, e em primeiro
   lugar.** Ajuda a separar povoamentos que o espectro sozinho confunde.
2. **Quatro das 15 ficaram fora do modelo** (barras esbatidas). A poda de
   80 → 46 features foi feita antes dos polígonos, só com pontos. Com os
   polígonos no treino, a importância mudou. A maior é uma categoria da COSc
   (`cos_410`), que no modelo atual não entra.
3. **As barras de erro são maiores que a própria importância em 12 das 15
   features.** Nenhuma feature é individualmente robusta entre folds
   espaciais.

## Auditoria metodológica

O projeto passou por duas rondas de revisão externa, à procura de fontes de
otimismo nos resultados. Testei cada suspeita voltando a correr o pipeline.
Algumas conclusões reduziram a confiança em números já publicados:

- **Seleção de features dentro da avaliação independente**: a poda de features
  tinha sido feita uma vez com o dataset completo, não repetida a cada
  partição da validação. Com seleção de features totalmente aninhada, o
  F1-macro desce de 0.715 para **0.683**.
- **Triagem de pureza espectral dos pontos de treino**: remove os pontos mais
  heterogéneos de cada classe, com um corte relativo (cerca de 12% dos pontos
  no dataset atual). Sem essa triagem, o F1-macro desce para **0.672**. Foi a
  maior fonte de otimismo identificada nessa ronda.
- **Um bug de codificação** (desencontro entre como o treino e a classificação
  da imagem completa tratavam a ausência de retorno LiDAR sobre água) foi
  corrigido, com melhoria medida antes/depois.
- Outras verificações (splitter de validação cruzada inconsistente entre
  scripts, sensibilidade ao tamanho dos blocos espaciais, exclusão de pontos
  duvidosos) também foram feitas, com o efeito medido em cada uma.

**Telhados classificados como água.** Numa inspeção visual encontrei telhados
metálicos/reflectores classificados como Água. O modelo nunca tinha visto um
exemplo desse tipo no treino. Acrescentei pontos `Urbano` nesses locais. Os
falsos positivos isolados caíram 86→42 pixels (-51%) e as manchas isoladas
40→6 (-85%). O mapa ficou melhor nos telhados, mas o F1-macro reportado desceu
(0.715→0.668). As maiores quedas foram em Agrícola (0.75→0.57) e Coníferas
(0.63→0.55). Nessa ronda entraram também pontos de pinheiro-manso, que o
modelo confunde com Eucalipto. A Água desceu menos (1.00→0.94), por passar a
ser testada contra telhados.

**Segmentação (OBIA) testada, resultado neutro**: o meu mentor sugeriu
classificar por objeto/segmento. Fiz um teste barato, com o valor médio
espectral do segmento SNIC e o tamanho do segmento como features. O efeito foi
nulo (+0.001 no f1-macro, dentro do ruído). Parece redundante com a fenologia
e a estrutura LiDAR já usadas.

**Reforço da classe Agrícola, o maior ganho do projeto.** Agrícola era a
classe mais pequena (24 pontos) e a mais instável entre as duas avaliações. Um
campo cultivado identifica-se bem no ortofoto, ao contrário das espécies
florestais. Por isso reforcei-a por fotointerpretação no GIS, sem visita ao
terreno. Ficou com 65 pontos aprovados após triagem (antes 24). O F1 de
Agrícola passou de 0.57→0.92 e **quase todas as outras classes melhoraram
também**, sem receberem nenhum ponto novo (ex: Coníferas 0.55→0.64, Solo nu
0.55→0.62). A exceção foi Eucalipto, que ficou em 0.78. A matriz de confusão
mostrava antes 3 pontos Agrícola confundidos com Coníferas, sem explicação
espectral óbvia. Essa confusão desapareceu com os novos pontos. Com poucos
exemplos, Agrícola não tinha uma região própria bem definida no espaço de
features e "invadia" o território de classes vizinhas e piorava também as
fronteiras delas.

**Áreas de treino em polígono.** Desenhei 554 polígonos sobre o ortofoto, com
a grelha Sentinel-2 de 10 m por cima. Cada um entra no treino com até 10
pixeis. Os pixeis de polígonos do bloco de teste nunca entram no treino desse
fold, e a avaliação continua a ser feita só nos pontos. O primeiro teste não
deu ganho (0.749 contra 0.756 só com pontos). Com a grelha por cima, vi que
muitos pontos estavam em pixeis onde a classe não cobria metade da área,
sobretudo em Rocha. Depois de os corrigir, os polígonos passaram a ganhar nos
5 folds e em 9 das 10 classes. Na avaliação independente, o F1-macro subiu de
0.746 para 0.796.

**As duas fontes de otimismo, recalculadas com o modelo atual:**

| Cenário de avaliação | F1-macro | Kappa | Acurácia |
|---|---|---|---|
| Avaliação independente reportada | 0.796 | 0.756 | 78.2% |
| + seleção de features repetida dentro de cada fold | 0.791 | 0.751 | 77.7% |
| + triagem de pureza espectral desativada | 0.776 | 0.738 | 76.6% |

Medidas em separado, a seleção de features vale agora 0.5 pontos percentuais
e a triagem de pureza 1.7. Com o modelo só de pontos valiam cerca de 3-4 cada.
Com os polígonos, o resultado depende menos de quais features entram e de
quais pontos ficam. O efeito combinado nunca foi testado. Somar os dois dá o
limite de baixo do intervalo.

**Desempenho esperado em dados novos: ~76-78% de acurácia / ~0.73-0.76 de
kappa.** Só com pontos era ~69-74% / ~0.66-0.70.

## Como ler estes números face à literatura publicada

Há trabalhos publicados com números mais altos do que os ~78% deste projeto.
Parte da diferença vem do desenho da avaliação e da dificuldade da tarefa.

Comparo aqui com um estudo que li na íntegra, **De Luca et al. (2022)**,
*Integrated use of Sentinel-1 and Sentinel-2 data and open-source machine
learning algorithms for land cover mapping in a Mediterranean region*
([European Journal of Remote Sensing, 55:1,
52-70](https://doi.org/10.1080/22797254.2021.2018667)). É um trabalho revisto
por pares, sobre Monchique, com a mesma combinação Sentinel-1 + Sentinel-2 +
Random Forest. Reporta **F-score de 90.33%**. As diferenças:

| | De Luca et al. (2022) | Este projeto |
|---|---|---|
| Classes | 7 | 10 |
| Espécies invasoras | não separadas | classe própria |
| Referência (treino) | 950 ROIs 4×4 px, fotointerpretados | 799 pontos (427 RTK no terreno, 372 marcados no GIS) e 554 polígonos desenhados no ortofoto |
| Referência (validação) | 658 ROIs fotointerpretados | os mesmos 799 pontos, em folds espaciais (os polígonos só entram no treino) |
| Separação espacial treino/validação | não imposta | blocos de 2 km |

O que isto muda:

1. **Mais classes tornam a tarefa mais difícil.** As fronteiras
   Invasoras/Caducifólias e Rocha/Solo nu geram erro aqui e não existem
   naquele estudo.
2. **A referência fotointerpretada mede a concordância com um
   fotointérprete.** Onde o intérprete e o classificador olham para o mesmo
   pixel ambíguo com o mesmo critério visual, tendem a concordar. Um ponto RTK
   medido no local pode discordar nos casos difíceis, por isso é uma
   referência mais exigente. Aqui só 427 dos 799 pontos de validação são RTK.
   Os outros foram marcados no GIS, por isso esta diferença vale só para
   parte da avaliação.
3. **Sem separação espacial, treino e validação partilham vizinhança.** Os
   ROIs de validação daquele estudo são independentes dos de treino, mas estão
   espalhados pela mesma área sem restrição de distância. Neste projeto, com
   o modelo só de pontos, cada fonte de otimismo que removi valeu 3-4 pontos
   percentuais.

Não é uma crítica ao estudo citado. Aquela avaliação mede quão bem o modelo
reproduz a interpretação visual na mesma paisagem. Esta tenta medir quão bem
generaliza para terreno que nunca viu, o que costuma dar números mais baixos.

## Um excerto do método

O pipeline completo não é público, mas a peça que mais condiciona os números
reportados cabe em poucas linhas:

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

Os 2 km foram escolhidos por heurística e o resultado **não é estável** ao
tamanho do bloco (testado de 500 m a 8 km). Falta fazer um variograma formal
dos resíduos.

## Limitações conhecidas

Rocha/Mato/Solo nu continuam com sobreposição espectral parcial (mistura
sub-pixel real no terreno, não resolvida por mais pontos de treino).
Coníferas/Eucalipto/Caducifólias/Invasoras também se confundem entre si em
menor grau. Testei várias abordagens de fenologia adicional, que não ajudaram
de forma consistente. A estrutura 3D via LiDAR foi a que teve mais impacto.

Os pontos de treino RTK tendem a concentrar-se perto de estradas/caminhos e
terreno acessível. É uma limitação física do posicionamento por satélite sob
copa densa ou em encostas íngremes.

## Sobre este repositório

O pipeline completo não está neste repositório. Ficam de fora os scripts de
processamento, diagnóstico e auditoria, com as respetivas parametrizações. Os
pontos de treino estão em `docs/data/pontos.geojson`, sem os dados do recetor
GNSS, para o mapa interativo os poder mostrar. As imagens em `output/` são exemplos do mapa final de Vieira do
Minho.

Para uma proposta de serviço de classificação LULC para outra área,
contactar: Daniel Rodrigues [drodrigues704@gmail.com / 963 240 494]

---

© Daniel Rodrigues. Todos os direitos reservados. Condições completas em
[LICENSE.md](LICENSE.md). Este conteúdo é disponibilizado para fins de
demonstração e avaliação de competências. Não inclui licença de uso,
reprodução ou exploração comercial da metodologia, código ou dados
subjacentes.
