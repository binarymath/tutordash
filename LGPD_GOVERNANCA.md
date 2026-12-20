# Guia de Governança e Conformidade LGPD — TutorDash

Este guia estabelece as diretrizes institucionais, técnicas e operacionais para uso seguro do **TutorDash** em escolas públicas e privadas, em conformidade com a **Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018)**, com foco especial na proteção de crianças e adolescentes (**Art. 14**).

---

## 1. Papéis e Responsabilidades (Art. 5º e Art. 37)

| Papel LGPD | Responsável | Atribuições |
| :--- | :--- | :--- |
| **Controlador** | Unidade Escolar / Secretaria de Educação | Define a finalidade pedagógica, autoriza o uso da ferramenta, controla as planilhas oficiais (Mapão SED, Tutoria, Prova Paulista, Anotações) e atende solicitações de titulares (pais/responsáveis e alunos). |
| **Operador / Ferramenta** | TutorDash (execução client-side no navegador) | Processa os dados em memória exclusivamente sob comando do usuário docente, sem banco de dados próprio de estudantes. |
| **Usuário Autorizado** | Direção, Coordenação e Professores Tutores | Segue as regras de acesso privado, sigilo de relatórios exportados e boas práticas de preenchimento de anotações. |

---

## 2. Bases Legais Recomendadas (Arts. 7º, 14 e 23)

O tratamento de dados acadêmicos de estudantes na escola **não deve depender do consentimento individual do docente**, mas sim de:

* **Rede Pública (ex.: SEE-SP / SED):** Cumprimento de obrigação legal/regulatória (LDB, ECA — **Art. 7º, II**) e execução de políticas públicas educacionais (**Art. 7º, III** e **Art. 23**).
* **Rede Privada:** Cumprimento de obrigação legal/regulatória (**Art. 7º, II**) e execução de contrato educacional (**Art. 7º, V**).
* **Regra transversal (Art. 14):** Todo tratamento envolvendo crianças e adolescentes deve observar prioritariamente o **melhor interesse do estudante**, com transparência aos pais ou responsáveis legais.

---

## 3. Política de Compartilhamento no Google Drive (Obrigatório)

> **PROIBIDO para dados de estudantes:** compartilhar planilhas contendo nomes, RA, notas, faltas ou anotações com a opção **"Qualquer pessoa com o link"**.

### Fluxo Seguro Recomendado
1. Mantenha todas as planilhas em modo **Restrito** no Google Drive institucional, compartilhadas apenas com as contas de e-mail da equipe gestora e tutores autorizados.
2. No TutorDash, acesse **Configurações → Acesso a Planilhas Privadas (Google)** e conecte sua conta institucional no modo padrão **Mínimo LGPD (`drive.file` + Google Picker)**.
3. Utilize o botão **"Selecionar do Drive"** em cada campo de planilha para autorizar **apenas os arquivos específicos** do TutorDash (Princípio da Necessidade — **Art. 6º, III**).
4. Revise periodicamente (ao início de cada semestre/ano letivo) as permissões de acesso das planilhas quando houver troca de professores ou tutores.

---

## 4. Cuidados com Dados Sensíveis em Anotações (Art. 5º, II e Art. 11)

Os formulários de anotações de tutoria são campos de texto livre que **não devem armazenar dados pessoais sensíveis** sem proteção adequada.

* **Evite registrar:** diagnósticos médicos, códigos CID, prescrições de medicamentos, detalhes de laudos psicológicos/psiquiátricos, religião, orientação sexual ou conflitos familiares sigilosos.
* **Prefira registros objetivos e pedagógicos:** *"Estudante em acompanhamento pela equipe de apoio/coordenação — plano de adaptação curricular em andamento; reforçar leitura guiada."*
* Caso informações clínicas ou de proteção social sejam necessárias, elas devem permanecer em **prontuário físico ou sistema oficial restrito da direção/conselho tutelar**, nunca em planilha geral de tutores.

---

## 5. Computadores Compartilhados, Reuniões e Exportações

### Em computadores da sala dos professores ou laboratórios
* Marque a opção **"Estou em computador compartilhado"** no banner inicial ou ative o **Modo Computador Compartilhado** em Configurações.
  * Nenhum link é gravado em `localStorage` (apenas `sessionStorage`).
  * A sessão é encerrada automaticamente após **15 minutos de inatividade**.
* Ao terminar, clique em **Encerrar Sessão** no topo da tela (ou em *Configurações → Limpar dados locais*), o que revoga o token Google OAuth e limpa todos os dados locais.
* **Downloads:** exclua imediatamente da pasta `Downloads` quaisquer arquivos `.pdf`, `.docx` ou `.xlsx` gerados no computador compartilhado e esvazie a Lixeira.

### Em reuniões, conselhos de classe e apresentações com projetor
* Ative o botão **Privacidade** no cabeçalho do TutorDash para mascarar automaticamente os nomes completos dos estudantes para iniciais (ex.: *"João Pedro Silva"* → *"J. P. S."*) na tela e nos relatórios exportados.
* Evite exibir o painel de **Ranking Top 5** em contextos abertos a terceiros ou responsáveis de outros alunos.

---

## 6. Checklist de Adoção Institucional pela Escola

- [ ] Ciência e autorização formal da Direção Escolar para uso da ferramenta com as planilhas internas.
- [ ] Registro da atividade de tratamento no inventário de dados da instituição / RIPD (quando exigido pela rede).
- [ ] Configuração das variáveis de ambiente oficiais (`VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_API_KEY` e `VITE_LGPD_CONTACT_EMAIL`).
- [ ] Verificação de que todas as planilhas vinculadas estão **restritas** (nenhuma em modo público).
- [ ] Orientação da equipe docente sobre o preenchimento estritamente pedagógico das anotações.
- [ ] Divulgação da página pública `/privacidade` no canal institucional e na tela de consentimento OAuth do Google Cloud.

---

## 7. Resposta a Incidentes e Direitos dos Titulares (Arts. 18 e 48)

* **Solicitações de pais/responsáveis (acesso, retificação ou eliminação):** devem ser atendidas diretamente na fonte oficial (SED / planilhas controladas pela escola). Como o TutorDash não mantém banco de dados próprio, qualquer correção ou remoção na planilha reflete imediatamente na próxima sincronização.
* **Incidente de segurança (ex.: link vazado ou conta comprometida):**
  1. Revogue imediatamente o compartilhamento da planilha no Google Drive e altere a senha da conta afetada.
  2. Revogue o acesso do aplicativo em [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
  3. Notifique o Encarregado pelo Tratamento de Dados (DPO) da escola/secretaria para avaliação de comunicação à ANPD e aos titulares conforme o Art. 48 da LGPD.

