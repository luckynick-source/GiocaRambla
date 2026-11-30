# GiocaRambla · Serate

Web app per le serate di gioco del mercoledì: tavoli con posti a meeple e lista d'attesa,
turnisti in ordine alfabetico, presenze, classifica di fine serata con medaglie e istogramma
mensile, registrazione con approvazione dell'amministratore.

- **Pagine:** HTML + JavaScript senza framework, in `public/`.
- **Dati e accesso (email + password):** [Supabase](https://supabase.com).
- **Hosting:** [Vercel](https://vercel.com), collegato a questo repository: ogni modifica
  su `main` si pubblica da sola.

## Messa in funzione (una volta sola)

### 1. Database su Supabase
1. Apri il progetto su supabase.com, menu a sinistra **SQL Editor**, poi **New query**.
2. Incolla tutto il contenuto di [`supabase/schema.sql`](supabase/schema.sql) e premi **Run**.
   Deve comparire "Success. No rows returned".
3. Menu **Authentication › Sign In / Providers › Email**: disattiva **Confirm email**
   (per la fase di prova, così ci si registra senza email di conferma) e salva.
4. Da **Project Settings › API** copia **Project URL** e la chiave **anon public**
   (o "publishable"). Mai usare la chiave `service_role` / "secret".

### 2. Sito su Vercel
1. Su vercel.com: **Add New › Project**, importa il repository `GiocaRambla`.
2. In **Environment Variables** aggiungi:
   - `SUPABASE_URL` = il Project URL
   - `SUPABASE_ANON_KEY` = la chiave anon public
3. **Deploy**. Il sito sarà su un indirizzo tipo `giocarambla.vercel.app`.

### 3. Primo accesso
Il **primo** utente che si registra diventa automaticamente amministratore e membro
approvato. Gli altri restano "in attesa di conferma" finché l'admin non li approva dal
pannello in fondo alla pagina.

## Struttura
| File | Cosa contiene |
|---|---|
| `public/index.html`, `public/style.css` | Pagina e grafica |
| `public/app.js` | Logica: turni, presenze, tavoli, classifiche, pannello admin |
| `supabase/schema.sql` | Tabelle, regole di accesso (RLS), admin automatico |
| `build.js` | Scrive `config.js` con le variabili d'ambiente durante il deploy |

## Prova in locale
```
SUPABASE_URL=... SUPABASE_ANON_KEY=... npm start
```
