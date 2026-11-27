# Bolso: como começar a usar

## 1. Colocar o app no iPhone
1. Abra **https://laurasertic.github.io/bolso/** no **Safari** do iPhone.
2. Toque em **Compartilhar** (o quadrado com a seta) → **Adicionar à Tela de Início**.
3. Abra pelo ícone novo, digite seu e-mail e uma senha (8+ caracteres) e toque em **"Primeira vez? Criar minha conta"**.
   - O app aceita **uma conta só**. Depois da sua, ninguém mais consegue criar conta.
   - Nas próximas vezes, use **Entrar**.

## 2. Apple Pay automático (Atalhos)
**No Bolso:** Ajustes → **Gerar minha chave do Atalho**. Deixe essa tela aberta: você vai copiar o endereço e a chave.

**No app Atalhos:**
1. Aba **Automação** → **+** (Nova Automação) → role até **Transação** (aparece como *Carteira*/*Transaction*; em alemão, *Transaktion*).
2. **Cartões:** marque o(s) cartão(ões) da Sparkasse. Deixe todas as categorias marcadas.
3. Escolha **Executar Imediatamente** (desligue "Notificar ao Executar" se quiser) → **Seguinte** → **Nova Automação em Branco**.
4. **Adicionar Ação** → busque **"Obter Conteúdo do URL"** (*Get Contents of URL*; em alemão, *Inhalte von URL abrufen*).
5. No campo **URL**, cole o **endereço** copiado do Bolso.
6. Toque na setinha **›** da ação para abrir as opções:
   - **Método:** `POST`
   - **Cabeçalhos** → Adicionar novo cabeçalho → chave `x-token`, valor: cole a **chave** do Bolso
   - **Corpo da Solicitação:** `JSON`. Adicione 3 campos do tipo **Texto**:
     | Chave | Valor (toque e escolha a variável) |
     |---|---|
     | `amount` | **Entrada do Atalho → Quantia** (*Amount*, *Betrag*) |
     | `merchant` | **Entrada do Atalho → Comerciante** (*Merchant*, *Händler*) |
     | `card` | **Entrada do Atalho → Cartão/Nome** (*Card*, *Karte*) |
7. Toque em **OK**. Pronto.

**Para testar:** pague qualquer coisa aproximando o iPhone e abra o Bolso. O gasto já aparece com a categoria certa.

> Se aparecer um erro no Atalho, abra a automação e confira se a chave está colada inteira, sem espaços.
> Gerar uma chave nova no Bolso desativa a anterior, e aí é preciso colar a nova no Atalho.

## 3. Sparkasse automática (tudo entra sozinho, 4× por dia)
Faça isso **no computador**, porque vai baixar um arquivo de chave. O Bolso também abre no navegador do Mac, com o mesmo login.
Endereço do Bolso: **https://laurasertic.github.io/bolso/**

**A. Criar a conta no Enable Banking (grátis)**
1. Entre em **enablebanking.com/sign-in** → coloque seu e-mail → clique no link que chega no e-mail.
2. Vá em **API applications** → **Register new application** e preencha:
   | Campo | O que colocar |
   |---|---|
   | Environment | **Production** |
   | Application name | `Bolso` |
   | Allowed redirect URLs | `https://laurasertic.github.io/bolso/` |
   | Description | `App pessoal para ver meus próprios gastos` |
   | GDPR / data protection e-mail | seu e-mail |
   | Privacy policy URL | `https://laurasertic.github.io/bolso/privacidade.html` |
   | Terms of service URL | `https://laurasertic.github.io/bolso/privacidade.html` |
   | Key | deixe o **navegador gerar** a chave |
3. Ao registrar, ele **baixa um arquivo `.pem`** (o nome é um código). Guarde, porque é a chave do seu app.
4. Na lista de aplicativos, no Bolso, clique em **Activate by linking accounts** → escolha a **sua Sparkasse** → entre com seu login do internet banking → confirme no **S-pushTAN**.
5. Copie o **Application ID** (o código que aparece no app "Bolso" da lista, igual ao nome do arquivo .pem).

**B. Ligar no Bolso**
1. Bolso → **Ajustes → Sparkasse automática**.
2. Cole o **ID do aplicativo**, escolha o arquivo **.pem** e toque em **Salvar chave**. A chave vai direto pro cofre do servidor e não aparece pra ninguém.
3. Busque a sua Sparkasse na lista → **Conectar Sparkasse** → login + **pushTAN** de novo.
   *(Sim, são duas vezes: a primeira ativa o app no Enable Banking, a segunda libera os dados pro Bolso.)*
4. Você volta pro Bolso, e ele traz os **últimos 90 dias** e o **saldo**.

**Depois disso:** ele atualiza sozinho às **6h, 11h, 16h e 21h** (horário de Berlim no inverno). Tem também o botão **↻ Atualizar** no Resumo.

**De tempos em tempos** a regra europeia pede pra renovar a autorização. O Bolso mostra um aviso laranja 10 dias antes. É só ir em Ajustes → **Renovar autorização** e confirmar no pushTAN.

> **Cartão de crédito da Sparkasse:** não vem por essa conexão (limitação da Sparkasse). Compras com ele pelo **Apple Pay** chegam pelo Atalho; as outras aparecem só quando a fatura cai na conta.
> **Importar extrato (CSV):** só precisa se você não conectar a Sparkasse. Não misture os dois, senão aparece repetido.

## 4. Avisos no celular
1. Abra o Bolso **pelo ícone da Tela de Início** (no Safari comum o iPhone não deixa).
2. **Ajustes → Avisos no celular → 🔔 Ligar avisos** → **Permitir**.
3. Chega um aviso de teste. A partir daí, cada gasto novo avisa com o valor, a categoria, quanto falta do limite e o total do mês.
- Apple Pay: o aviso chega na hora. Sparkasse: chega quando o gasto aparecer na atualização (4× por dia).
- Pra desligar: no mesmo lugar, ou em Ajustes do iPhone → Notificações → Bolso.

## 5. Dicas
- **Categoria errada?** Toque no gasto → escolha a categoria certa → deixe marcado *"Sempre colocar nesta categoria…"*. O app corrige todos os parecidos e aprende para os próximos.
- **Limites:** Ajustes → Limite por categoria. A barra fica laranja perto do limite e vermelha quando passa.
- **Gasto em dinheiro:** botão **+** no Resumo.
- **Transferência entre suas contas** (ex.: pra poupança): mude a categoria para **Transferências**. Ela não conta como gasto.
