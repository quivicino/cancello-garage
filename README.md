# Cancello e garage — web app via Shelly Cloud

Pagina mobile con due pulsanti (Cancello, Garage) da tenere premuti ~0,7 s, protetta da PIN.
Gira come Cloudflare Worker gratuito: auth key Shelly, device ID e PIN stanno solo come segreti
lato server; il telefono vede solo la pagina e manda il PIN.

## Sicurezza
- Auth key mai nel browser: la chiamata a Shelly Cloud parte dal Worker.
- URL segreto (`PATH_TOKEN`) + PIN verificato lato server; qualsiasi altro percorso risponde 404.
- PIN errato: 1 s di ritardo, dopo 5 errori blocco 15 min per IP (contatore in memoria del Worker,
  quindi un freno, non una garanzia: usa PIN di 6+ cifre e un token lungo).
- "Ricorda su questo telefono" salva il PIN in localStorage: comodo, ma chi ha il telefono sbloccato apre. "Blocca" lo cancella.

## Dati da prendere nell'app Shelly
1. **Server URI e auth key**: Impostazioni utente → *Authorization cloud key* → "Get key".
   Il server è tipo `https://shelly-103-eu.shelly.cloud`: in `SHELLY_HOST` metti solo `shelly-103-eu.shelly.cloud`.
   (Se rigeneri la key, quella vecchia smette di funzionare.)
2. **Device ID** di ciascun Shelly: dispositivo → Impostazioni → *Device information* → *Device ID* (12 cifre esadecimali).

## Messa online (circa 10 minuti)
1. Account gratuito su dash.cloudflare.com → Workers & Pages → Create → Worker "Hello World" → Deploy.
2. Edit code: sostituisci tutto con `worker.js` → Deploy.
3. Settings → Variables and Secrets → aggiungi come **Secret**:
   `SHELLY_HOST`, `SHELLY_KEY`, `ID_CANCELLO`, `ID_GARAGE`, `PIN`, `PATH_TOKEN`
   (token casuale, es. da `openssl rand -hex 12`). Opzionale come testo: `PULSE` (secondi, default 1).
4. Apri `https://<nome>.<tuo-sottodominio>.workers.dev/<PATH_TOKEN>` sul telefono → Condividi → *Aggiungi a Home*.

## Note
- Comando inviato: `POST /v2/devices/api/set/switch` con `{"id":…, "channel":0, "on":true, "toggle_after":PULSE}`.
  Se sul relè hai già impostato auto-off, il `toggle_after` è ridondante ma innocuo.
- Shelly Cloud accetta 1 richiesta/s: due tocchi ravvicinati possono dare "Troppo veloce".
- La risposta 200 dice che il cloud ha accettato il comando, non che il cancello si sia mosso.

## Deploy automatico da GitHub
Cloudflare → Workers & Pages → Create → *Import a repository* → scegli `cancello-garage`.
A ogni push su `main` Cloudflare rifà il deploy. I segreti si impostano solo su Cloudflare
(Settings → Variables and Secrets), mai nel repo.
