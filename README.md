<p align="center"><img src="main/build/icons/256x256.png" width="128" alt="Ícone do Exile Play"></p>

<h1 align="center">Exile Play</h1>

<p align="center">Veja quanto vale um item do Path of Exile 2 sem sair do jogo.</p>

<p align="center"><a href="https://github.com/Willvinicius2/exile-will/releases/latest/download/Exile-Play-Setup.exe"><img src="docs/botao.png" width="420" alt="Baixar o Exile Play para Windows"></a></p>

<p align="center">Clique no botão roxo. O download começa na hora.</p>

![Lista de anúncios do Exile Play](docs/lista.png)

![Bancada de craft do Exile Play](docs/craft.png)

<sub>Telas com itens e preços de exemplo.</sub>

**Este programa se chamava Exile Will.** É o mesmo, com nome novo. Quem já tinha instalado recebe a versão nova sozinho, sem perder as configurações.

## Como baixar e instalar

**1. Clique no botão roxo lá em cima, "Baixar o Exile Play".**
Se preferir, [baixe por este link](https://github.com/Willvinicius2/exile-will/releases/latest/download/Exile-Play-Setup.exe). Você não precisa de conta no GitHub. Não use o botão verde **Code** nem os arquivos **Source code**: eles são só para programadores.

**2. Abra o arquivo `Exile-Play-Setup.exe`.**
Ele aparece no canto de cima do navegador e também na pasta **Downloads**. Se o navegador disser que o arquivo não é baixado com frequência, escolha **Manter**.

<img src="docs/passo2.png" width="600" alt="O arquivo Exile-Play-Setup.exe na lista de downloads do navegador">

**3. Se o Windows mostrar um aviso azul, clique em "Mais informações" e depois em "Executar assim mesmo".**
O aviso aparece porque o instalador ainda não tem uma assinatura digital, que é paga. Só continue se você baixou desta página. Quem quiser pode conferir todo o código aqui.

<img src="docs/passo3.png" width="600" alt="Primeiro Mais informações, depois Executar assim mesmo">

**4. Espere uns segundos.** Ele instala e abre sozinho, sem mais perguntas.

<img src="docs/passo4.png" width="600" alt="O ícone roxo do Exile Play perto do relógio">

**5. Abra o Path of Exile 2** em **janela** ou **janela sem borda**, pare o mouse em cima de um item e aperte **Ctrl + D** ou **Ctrl + E**.

<sub>As imagens dos passos são ilustrações: no seu computador pode ser um pouco diferente.</sub>

## O que ele faz

| Teclado      | Controle de Xbox                   | O que aparece                          |
| ------------ | ---------------------------------- | -------------------------------------- |
| **Ctrl + D** | Um clique no **R3**                | Só o valor aproximado, do lado do item |
| **Ctrl + E** | Um clique no **L3**                | A lista de anúncios do mercado         |
| **Ctrl + G** | Um clique no **L3 e no R3** juntos | A bancada de craft do item             |
| **Esc**      | **B**                              | Fecha a lista ou a bancada             |

Na lista você escolhe quais modificadores comparar, muda ou tira o mínimo de cada um, ou de todos de uma vez em **Qualquer valor**, abre o item do anúncio e continua a busca no site oficial. Os anúncios vêm direto do trade oficial e a lista se atualiza enquanto está aberta. Para moedas, o site oficial só lista as trocas para quem entra na conta, então aparece a média do mercado.

**Item com modificador faltando:** se o seu item tem só 3 modificadores, por exemplo, a lista avisa que ele tem **3 modificadores vazios**, diz quantos são prefixos e quantos são sufixos, e só compara com itens que também têm esse espaço livre. Assim o preço não sai de um item cheio, que vale mais. O preço rápido e a bancada fazem igual. Para comparar também com os cheios, desligue essa linha em **Comparar por**.

**Item sem identificar:** ele compara com outros iguais que também estão sem identificar. Se for único, mostra quais podem ser e quanto vale cada um.

**Bancada de craft:** o item fica no meio, com os materiais em volta, como no baú de moedas: orbes, runas, núcleos da alma, ídolos, essências, presságios do Ritual, ossos do Abismo, catalisadores, marcas da forja, ligas, emoções líquidas e Vaal. Clique em um material para ver, à direita, o que pode vir, o que não pode e a chance de cada modificador. Clique em **Usar** para simular o resultado, um material depois do outro, com desfazer e a soma do gasto. Nada é gasto no jogo. As runas entram nos engastes do item, e o **Orbe do Artífice** abre mais um. Embaixo do nome do item, o botão **Pesquisar** mostra o **valor estimado** dele como está naquele momento, tirado dos anúncios parecidos. Ele só pesquisa quando você clica, para não gastar o limite de buscas do trade. Pesquise de novo depois de usar um material e veja se o craft valorizou o item. À esquerda ficam as sugestões. Marque com a estrela o que interessa. O jogo não divulga as chances reais, então as porcentagens são uma estimativa, com os pesos publicados pelo [PoE2DB](https://poe2db.tw).

No controle, pare em cima do item e dê um clique no analógico, como um clique de mouse. Segurar não faz nada, então o jogo continua usando o **L3** e o **R3** normalmente. Na bancada, o analógico anda pelos materiais e já mostra a chance de cada um, **A** usa, **X** desfaz, um clique no **R3** pesquisa o valor do item e **LB** e **RB** trocam de aba. Quando a aba junta os níveis do material num espaço só, **Y** troca o nível. O controle é uma função nova e ainda está em teste.

**Com loja de NPC ou baú aberto**, o jogo, desde a versão 1.0, manda qualquer tecla para a caixa de busca da janela e não entrega o item. Isso vale para todos os programas de preço. O Exile Play avisa quando acontece. Em **Shift + Espaço** > engrenagem > **Atalhos**, a opção "Com loja ou baú aberto, tentar pelo chat" tenta contornar: é experimental.

## Perguntas comuns

**Já uso o Exiled Exchange 2 ou outro programa de preço. Posso deixar os dois abertos?**
Não. Os dois usam os mesmos atalhos. Feche o outro antes. Na primeira vez, o Exile Play copia as suas configurações do Exiled Exchange 2.

**Apareceu "Espere Ns".**
É o limite de buscas do trade oficial. A lista faz a contagem e continua sozinha.

**Marquei muitos modificadores e ele comparou por menos.**
Sem login, o trade oficial limita o tamanho de cada busca. O Exile Play faz a conta e, quando não cabe tudo, tira primeiro os filtros que pesam pouco e só depois os modificadores menos importantes.

**O preço é exato?**
Não, é uma estimativa a partir dos anúncios parecidos. Itens raros muito bons podem valer bem mais.

**Apareceu "O jogo está em English".**
O idioma do Exile Play precisa ser o mesmo do jogo. No jogo, aperte **Shift + Espaço**, clique na engrenagem e mude em **Geral**.

**Onde mudo os atalhos e a liga?**
No jogo, aperte **Shift + Espaço** e clique na engrenagem.

**Como atualizo?**
Quando sai versão nova, ele baixa sozinho e mostra um botão verde **Atualizar** no alto da lista. Um clique instala e abre de novo. Se preferir, ela entra quando você fechar o programa.

Para procurar na hora, clique com o botão direito no ícone do Exile Play, perto do relógio do Windows, e escolha **Procurar atualização**. Ele diz se você já tem a mais nova. Quando a versão nova termina de baixar, o mesmo lugar do menu vira **Atualizar para a (versão) agora**. Dentro do jogo, o mesmo fica em **Shift + Espaço**, engrenagem, **Sobre e atualização**.

<img src="docs/atualizar.png" width="600" alt="Botão direito no ícone perto do relógio, depois Procurar atualização">

**Como desinstalo?**
Em Configurações do Windows > Aplicativos > Exile Play.

## Para quem programa

```sh
(cd main && npm ci)
cd renderer && npm ci && npm run build
cd ../main && npm run build
npx electron-builder build --win --publish never
```

As imagens desta página saem de `docs/fonte`, e os ícones de `main/build/make-icons.py`. A lista de modificadores e de runas da tela de craft sai de `dataParser/craft`, e os nomes das runas novas de `dataParser/augments`, com os dados do [RePoE](https://github.com/repoe-fork/poe2) (MIT). Os pesos e as essências vêm do [PoE2DB](https://poe2db.tw) e ficam em `renderer/public/data/craft-poe2db.json`, sob a licença [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/): esse arquivo não pode ser usado para fins comerciais.

Um commit com uma tag `v1.2.3` gera o instalador e a versão pelo GitHub Actions. O número da tag precisa ser o mesmo do `main/package.json`.

## Créditos e licença

O Exile Play é uma versão modificada do **[Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2)**, do Kvan7, que nasceu do **[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)**, do Alexander Drozdov. Sem o trabalho deles este programa não existiria. As médias de preço vêm do [poe.ninja](https://poe.ninja/), pelo serviço do Exiled Exchange 2.

Esta não é a versão oficial de nenhum dos dois projetos: problemas do Exile Play devem ser relatados aqui, não a eles. O código foi modificado com ajuda de inteligência artificial (Claude).

Distribuído sob a [licença MIT](LICENSE), menos os pesos e as essências do PoE2DB, que são CC BY-NC-SA 3.0. Este produto não é afiliado nem endossado pela Grinding Gear Games.
