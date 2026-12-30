# Struktuuri andmed

Organisatsiooni struktuuri leht ehitatakse failist **`struktuur.xlsx`**. Koodi muutma ei pea.

## Kuidas uuendada

Kõige lihtsam on teha muudatused toimetamislehel: <https://tarmokouhkna.github.io/mamma-org_struct/toimeta/>

1. Kolleeg avab toimetamislehe, muudab ja lohistab inimesi ning vajutab **Laadi fail alla**. Ta saadab faili Tarmole. Tema brauserist midagi avalikule lehele ei jõua.
2. Tarmo avab saadud faili samal lehel („Ava fail, mille keegi sulle saatis“). Muudatuste loend näitab, mille poolest see avalikust lehest erineb, ja leht hoiatab, kui fail on tehtud vanema versiooni põhjal.
3. Tarmo vajutab **Avalda**. Muudatus on avalikul lehel näha umbes minuti pärast, vahel võtab kuni 10 minutit. Oma muudatusi tehes saab Tarmo samamoodi kohe avaldada.

Kui avalik seis on vahepeal muutunud, siis „Avalda“ midagi üle ei kirjuta, vaid näitab uut võrdlust.

### Avaldamise võti

Nupp „Avalda“ on ainult selles brauseris, kuhu on sisestatud GitHubi võti (toimetamislehel „Seadista avaldamine“, seal on ka sammud). Võti lubab muuta ainult selle repo sisu, kehtib aasta ja seda saab igal ajal tühistada: <https://github.com/settings/personal-access-tokens>. Võti jääb brauseri mällu, seega ära sisesta seda ühises arvutis.

### Ilma võtmeta

Ava GitHubis see kaust, vali **Add file → Upload files**, lohista fail sisse (nimi peab olema täpselt `struktuur.xlsx`, mitte nt `struktuur (1).xlsx`) ja vajuta **Commit changes**.

## Kui muudad otse Excelis

Fail `struktuur.xlsx` on seesama, mida toimetamisleht teeb, ja seda võib muuta ka Excelis (juhend on faili esimesel lehel „Juhend“). Enne üleslaadimist vaata lehe „Struktuur“ ülaosas olekurida: **roheline** tähendab, et fail on korras, **punane** näitab, mitu viga on. Veerg „Kontroll“ näitab iga rea juures, mis on valesti.

Excelis saab muuta ainult valgeid lahtreid. Ridu lisada, kustutada ega sortida ei saa (filtreerida saab): uus ametikoht läheb esimesele tühjale reale, kaotatud ametikoha rea sisu tühjendatakse. Lehtede kaitse ja kontrollvalemid on tehtud skriptiga `tools/loo_struktuur_xlsx.py`. Kui lehe kaitse on vaja maha võtta (nt veeru lisamiseks), käivita skript uuesti: see võtab andmed olemasolevast failist ja ehitab kaitse ja kontrollid uuesti.

## Lühidalt veergudest (leht „Struktuur“)

| Veerg | Sisu |
|---|---|
| ID | ametikoha püsiv kood; peidus ja lukus, tekib uuel real ise (`koht-<rea number>`) |
| Ülemus | ülemuse ametikoha ID; tegevjuhil tühi |
| Osakond | osakonna lühinimi lehelt „Osakonnad“ (nt Tootmine); tegevjuht ja staabirollid: „Juhtkond“ |
| Amet | ametinimetus |
| Nimi | inimene; vaba koha puhul tühi ja Märkus „vakantne“ |
| E-post | täidetud korral avab nimele klõpsamine e-kirja |
| Arv | grupirea suurus (nt Kokk 2) |
| Ameti märkus | sulgudes ameti järel; „teenusena“ teeb rea halliks |
| Märkus | sulgudes nime järel, nt „vanemapuhkusel“ |
| Otsingusõnad | lisasõnad otsingu jaoks |

Leht on avalik: lisa ainult nimi, amet ja tööaadress, mitte muid isikuandmeid.

Osakonnal on lehel „Osakonnad“ kaks nime: **lühinimi** (Struktuuri lehe rippmenüüs, lukus) ja **pealkiri** (lehel nähtav). Osakonna ümbernimetamiseks muuda ainult pealkirja.

## Failid

- `index.html`: avalik leht. `toimeta/`: toimetamisleht. `yhine/`: mõlema ühine kujundus ja Exceli lugemine.
- Pärast CSS- või JS-faili muutmist käivita `python3 tools/versioonid.py`: see annab muudetud failidele lehtedel uue aadressi, et brauserid ei kasutaks vana koopiat.
- `toimeta/mall.xlsx`: tühi Exceli mall, millesse toimetamisleht andmed kirjutab. Kui muudad failis `tools/loo_struktuur_xlsx.py` tabeli ülesehitust, tee ka mall uuesti: `python3 tools/loo_struktuur_xlsx.py --mall` (lehekaitse parool tuleb keskkonnamuutujast `STRUKTUUR_PAROOL`).
