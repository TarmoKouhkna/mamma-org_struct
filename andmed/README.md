# Struktuuri andmed

Organisatsiooni struktuuri leht ehitatakse failist **`struktuur.xlsx`**. Koodi muutma ei pea.

## Kuidas uuendada

1. Kolleeg muudab Excelis faili `struktuur.xlsx` (juhend on faili esimesel lehel „Juhend“) ja saadab selle Tarmole.
2. Enne üleslaadimist ava fail ja vaata lehe „Struktuur“ ülaosas olekurida: **roheline** tähendab, et fail on korras, **punane** näitab, mitu viga on. Veerg „Kontroll“ näitab iga rea juures, mis on valesti.
3. Ava GitHubis see kaust, vali **Add file → Upload files**, lohista fail sisse (nimi peab olema täpselt `struktuur.xlsx`) ja vajuta **Commit changes**.
4. Leht uueneb mõne minuti pärast. Kui vana seis jääb ette, värskenda lehte.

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
