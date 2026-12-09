# Tri Relay · Can Xaubet

App: https://crisdll.github.io/tri-relay-can-xaubet/

Repositori: https://github.com/crisdll/tri-relay-can-xaubet

Miniapp gratuïta, en català i sense comptes d’usuari, per apuntar-se a l’entrenament de cada dilluns. Projecte independent de `tri-relay`.

## Regles

- Hora oficial del servidor: `Europe/Madrid`, amb canvi d’hora d’estiu inclòs.
- La inscripció s’obre diumenge a les 00:00 i es tanca dilluns a les 12:00.
- Nom, cognoms, soci de Can Xaubet (sí/no) i run de les 19:40 (sí/no) obligatoris.
- Només els no socis consumeixen les 10 places. La resta entren a la reserva per ordre d’inscripció. Els socis tenen plaça sense consumir aquest límit.
- Dilluns a partir de les 12:00 no hi ha altes noves, tampoc de socis ni a la reserva. Es poden fer baixes. Les reserves ja existents pugen automàticament quan hi ha una baixa d’un no soci confirmat.
- Una baixa d’un soci no allibera una plaça de no soci. Una baixa d’una reserva només actualitza l’ordre d’espera.
- La llista es consulta en obrir l’app i en tornar-hi des d’una altra pantalla. No hi ha consultes periòdiques. Les altes i baixes es comproven al servidor amb un bloqueig compartit per evitar ocupar alhora l’última plaça.
- No hi ha autenticació. El navegador guarda una clau aleatòria per poder donar de baixa les inscripcions fetes des d’aquell navegador. La clau no apareix a la llista pública. Canviar de navegador o esborrar les seves dades fa perdre aquesta possibilitat; es pot gestionar la baixa al full de Google Sheets.
- Si s’edita el full directament, l’app recalcula places i reserves en la consulta següent. Cal conservar les capçaleres i no modificar les columnes tècniques ocultes.

## Full de Google Sheets

El full nou tindrà dues pestanyes estables (no es crea una pestanya cada setmana):

- **Llista actual**: títol amb data de dilluns, resum de places, socis, reserves i run; després una taula llegible amb nom, cognoms, soci, run, estat, dilluns, data d’inscripció, data de baixa i ordre. Primer els no socis confirmats, després els socis, les reserves i les baixes. Els ID i les claus de gestió es guarden en columnes ocultes.
- **Històric**: les mateixes columnes per a les setmanes anteriors. S’hi traslladen les dades quan l’app es consulta per primera vegada després del canvi de setmana (dimarts). L’arxivament conserva els estats finals i les baixes.

La manager pot esborrar les files de l’històric directament amb permís d’edició. No hi ha funcions per a la manager a l’app. Les capçaleres són a la fila 5: s’han de conservar les files 1–5. Per enviar al gimnàs, es pot copiar o imprimir la pestanya «Llista actual».

## Provar la demo local

1. Executa `npm start` des d’aquesta carpeta.
2. Obre `http://127.0.0.1:8083/?demo=1`.

La demo comença amb 9 no socis i 1 soci, per provar l’última plaça, la reserva i les baixes. Només desa dades en aquest navegador i manté oberta la inscripció de prova encara que sigui entre setmana.

## Connectar les dades reals (sense pagar)

1. Crea **un full de Google Sheets nou** per a Can Xaubet, separat del calendari de triatló.
2. Al full nou, ves a **Extensions → Apps Script**.
3. Substitueix el contingut de `Código.gs` pel de `google-apps-script/Code.gs` d’aquest projecte.
4. Desa, selecciona la funció `setup` i prem **Executar**. Autoritza-la amb el teu compte de Google. Es creen «Llista actual» i «Històric»; no esborra cap pestanya existent.
5. Ves a **Implementar → Nueva implementación → Aplicación web**. Executar com a **tu** i accés **Cualquier usuario** (sense iniciar sessió). Aquest accés correspon a la web app; no cal publicar el full de càlcul.
6. Copia la URL acabada en `/exec` a `apiUrl` dins `docs/config.js`.
7. Puja aquest projecte a un repositori nou de GitHub, activa Pages des de `main`, carpeta `/docs`, i fes servir la URL HTTPS per obrir-lo o vincular-lo a Telegram.
8. Comparteix el full amb la manager amb permís d’edició si ha de poder esborrar l’històric. No comparteixis permisos d’edició públicament.

Quan es modifiqui Apps Script després de publicar-lo: **Implementar → Gestionar implementaciones → llapis → Nueva versión → Implementar**, conservant la mateixa URL.

### Correcció del canvi de setmana (versió 2)

La primera versió podia llegir una data del full com a objecte `Date` i tornar-la a escriure com a text llarg («Mon Dec 07 2026…»). Comparar aquest text amb `2026-12-14` impedia traslladar les files antigues a l’històric, tot i haver actualitzat el títol.

La versió 2 normalitza dates reals de Sheets, dates ISO, dates locals i aquests textos llargs abans de comparar les setmanes. També recupera el format llegible de les hores d’inscripció i baixa, i fixa text pla a les escriptures noves. Fa servir la zona horària del full per interpretar dates ja existents. Una data no reconeguda atura l’operació abans d’esborrar cap fila.

Per aplicar-la, substitueix tot `Código.gs` pel fitxer `google-apps-script/Code.gs` actualitzat i publica una nova versió de la implementació existent. En tornar a obrir l’app, les files antigues es traslladaran primer a «Històric» i després es netejarà «Llista actual». Es mantenen els ID, les claus, els estats i les baixes; reobrir l’app no duplica les files arxivades.

La versió real no estarà connectada fins que s’hagi configurat `apiUrl`. Sense aquesta URL, la pantalla mostra clarament el mode de demostració.

## Comprovacions

`npm test`: límits i horaris, canvi d’hora, reserva i promocions després del tancament, baixes, duplicats/reintents, validació, privadesa de claus, escriptura literal al full, arxivament i bloqueig de concurrència.

No calen serveis de pagament, subscripcions ni tasques programades. Google Apps Script i GitHub Pages estan subjectes als límits dels respectius serveis gratuïts.
