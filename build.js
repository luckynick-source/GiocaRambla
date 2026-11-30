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
fs.writeFileSync(path.join(out, 'config.js'),
  'window.GR_CONFIG=' + JSON.stringify({ url, key }) + ';\n');
console.log('dist/ pronta');
