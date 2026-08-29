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

799 pontos de treino, 10 classes, avaliados por validação cruzada em
blocos espaciais e por nested cross-validation.

| | CV normal | Avaliação independente |
|---|---|---|
| Acurácia | 68.7% | 66.7% |
| Kappa | 0.649 | 0.626 |
| F1-macro | 0.695 | 0.668 |

Para contexto: é um resultado sólido para classificação de uso do solo a
10 m de resolução com 10 categorias, obtido com validação mais exigente
do que a habitual — não é, nem se apresenta como, precisão cadastral. Os
números desceram face a uma versão anterior deste modelo (f1-macro 0.715)
— não porque o mapa piorou, mas porque a avaliação ficou mais honesta (ver
secção de auditoria abaixo, último ponto).

Desempenho por classe (F1, ordenado pela avaliação independente):

| Classe | F1 (CV) | F1 (independente) |
|---|---|---|
| Água | 0.95 | 0.94 |
| Eucalipto | 0.78 | 0.78 |
| Urbano | 0.73 | 0.73 |
| Caducifólias | 0.74 | 0.72 |
| Rocha | 0.69 | 0.65 |
| Mato/Veg. rasteira | 0.66 | 0.62 |
| Invasoras | 0.58 | 0.59 |
| Agrícola | 0.69 | 0.57 |
| Coníferas | 0.57 | 0.55 |
| Solo nu/pouca veg | 0.57 | 0.55 |

Nota: Agrícola tem o maior salto entre as duas colunas (0.69→0.57) — não
porque o modelo seja pior nessa classe, mas porque é a classe com menos
pontos (24), o que torna a estimativa mais sensível a sorte de partição
entre folds do que nas outras classes. A média macro sozinha esconde essa
diferença de incerteza entre classes.

## Exemplo de resultado

![Mapa de classificação de Vieira do Minho](output/mapa_classificacao_definitivo.png)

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

**Intervalo honesto de desempenho esperado em dados novos: ~63-69% de
acurácia / ~0.60-0.65 de kappa** — um intervalo, não um número único
otimizado para parecer melhor.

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

© Daniel Rodrigues. Todos os direitos reservados. Este conteúdo é
disponibilizado para fins de demonstração e avaliação de competências —
não inclui licença de uso, reprodução ou exploração comercial da
metodologia, código ou dados subjacentes.
