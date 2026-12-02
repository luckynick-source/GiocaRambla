// Prepara la cartella dist/ per Vercel: copia public/ e scrive config.js
// con le variabili d'ambiente SUPABASE_URL e SUPABASE_ANON_KEY.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, 'public');
const out = path.join(__dirname, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });

// Toglie spazi, a capo e virgolette incollati per sbaglio
const pulisci = v => String(v || '').replace(/[\s"'`]/g, '');
const url = pulisci(process.env.SUPABASE_URL).replace(/\/+$/, '');
const key = pulisci(process.env.SUPABASE_ANON_KEY);
if (!url || !key) console.warn('ATTENZIONE: SUPABASE_URL o SUPABASE_ANON_KEY non impostate.');
if (/[^\x21-\x7e]/.test(url + key)) console.warn('ATTENZIONE: SUPABASE_URL o SUPABASE_ANON_KEY contengono caratteri non validi (ad es. "…"): ricopiale per intero.');
// Versione nei link a app.js e style.css: dopo ogni aggiornamento telefoni e browser
// scaricano i file nuovi invece di usare quelli vecchi rimasti in memoria.
const ver = (process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 12);
const idx = path.join(out, 'index.html');
fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8')
  .replace('href="style.css"', `href="style.css?v=${ver}"`)
  .replace('src="config.js"', `src="config.js?v=${ver}"`)
  .replace('src="app.js"', `src="app.js?v=${ver}"`)
  .replace('versione di prova', `versione di prova · aggiornata il ${new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`));
fs.writeFileSync(path.join(out, 'config.js'),
  'window.GR_CONFIG=' + JSON.stringify({ url, key }) + ';\n');
console.log('dist/ pronta');
