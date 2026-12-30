<p align="center"><img src="main/build/icons/256x256.png" width="128" alt="Ícone do Exile Will"></p>

<h1 align="center">Exile Will</h1>

<p align="center">Veja quanto vale um item do Path of Exile 2 sem sair do jogo.</p>

<p align="center"><a href="https://github.com/Willvinicius2/exile-will/releases/latest/download/Exile-Will-Setup.exe"><img src="docs/botao.png" width="420" alt="Baixar o Exile Will para Windows"></a></p>

<p align="center">Clique no botão roxo. O download começa na hora.</p>

![Lista de anúncios do Exile Will](docs/lista.png)

<sub>Tela com itens de exemplo.</sub>

## Como baixar e instalar

**1. Clique no botão roxo lá em cima, "Baixar o Exile Will".**
Se preferir, [baixe por este link](https://github.com/Willvinicius2/exile-will/releases/latest/download/Exile-Will-Setup.exe). Você não precisa de conta no GitHub. Não use o botão verde **Code** nem os arquivos **Source code**: eles são só para programadores.

**2. Abra o arquivo `Exile-Will-Setup.exe`.**
Ele aparece no canto de cima do navegador e também na pasta **Downloads**. Se o navegador disser que o arquivo não é baixado com frequência, escolha **Manter**.

<img src="docs/passo2.png" width="600" alt="O arquivo Exile-Will-Setup.exe na lista de downloads do navegador">

**3. Se o Windows mostrar um aviso azul, clique em "Mais informações" e depois em "Executar assim mesmo".**
O aviso aparece porque o instalador ainda não tem uma assinatura digital, que é paga. Só continue se você baixou desta página. Quem quiser pode conferir todo o código aqui.

<img src="docs/passo3.png" width="600" alt="Primeiro Mais informações, depois Executar assim mesmo">

**4. Espere uns segundos.** Ele instala e abre sozinho, sem mais perguntas.

<img src="docs/passo4.png" width="600" alt="O ícone roxo do Exile Will perto do relógio">

**5. Abra o Path of Exile 2** em **janela** ou **janela sem borda**, pare o mouse em cima de um item e aperte **Ctrl + D** ou **Ctrl + E**.

<sub>As imagens dos passos são ilustrações: no seu computador pode ser um pouco diferente.</sub>

## O que ele faz

| Teclado | Controle de Xbox | O que aparece |
| --- | --- | --- |
| **Ctrl + D** | Segurar **L3 + R3** | Só o valor aproximado, do lado do item |
| **Ctrl + E** | Segurar **Y** | A lista de anúncios do mercado |
| **Esc** | **B** | Fecha a lista |

Na lista você escolhe quais modificadores comparar, muda o mínimo de cada um, abre o item do anúncio e continua a busca no site oficial. Os anúncios vêm direto do trade oficial e a lista se atualiza enquanto está aberta.

O controle é uma função nova e ainda está em teste.

## Perguntas comuns

**Já uso o Exiled Exchange 2 ou outro programa de preço. Posso deixar os dois abertos?**
Não. Os dois usam os mesmos atalhos. Feche o outro antes. Na primeira vez, o Exile Will copia as suas configurações do Exiled Exchange 2.

**Apareceu "Espere Ns".**
É o limite de buscas do trade oficial. A lista faz a contagem e continua sozinha.

**O preço é exato?**
Não, é uma estimativa a partir dos anúncios parecidos. Itens raros muito bons podem valer bem mais.

**Apareceu "O jogo está em English".**
O idioma do Exile Will precisa ser o mesmo do jogo. No jogo, aperte **Shift + Espaço**, clique na engrenagem e mude em **Geral**.

**Onde mudo os atalhos e a liga?**
No jogo, aperte **Shift + Espaço** e clique na engrenagem.

**Como desinstalo?**
Em Configurações do Windows > Aplicativos > Exile Will.

## Para quem programa

```sh
(cd main && npm ci)
cd renderer && npm ci && npm run build
cd ../main && npm run build
npx electron-builder build --win --publish never
```

Um commit com uma tag `v1.2.3` gera o instalador e a versão pelo GitHub Actions. O número da tag precisa ser o mesmo do `main/package.json`.

## Créditos e licença

O Exile Will é uma versão modificada do **[Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2)**, do Kvan7, que nasceu do **[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)**, do Alexander Drozdov. Sem o trabalho deles este programa não existiria. As médias de preço vêm do [poe.ninja](https://poe.ninja/), pelo serviço do Exiled Exchange 2.

Esta não é a versão oficial de nenhum dos dois projetos: problemas do Exile Will devem ser relatados aqui, não a eles. O código foi modificado com ajuda de inteligência artificial (Claude).

Distribuído sob a [licença MIT](LICENSE). Este produto não é afiliado nem endossado pela Grinding Gear Games.
