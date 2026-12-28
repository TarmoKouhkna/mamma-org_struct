"""Ehitab andmed/struktuur.xlsx kaitstud ja kontrollidega kujul uuesti.

Kasutus:  python3 tools/loo_struktuur_xlsx.py [sisend.xlsx] [väljund.xlsx]
Andmed võetakse olemasolevast failist (vaikimisi andmed/struktuur.xlsx);
vormindus, rippmenüüd, kontrollvalemid ja lehekaitse tehakse uuesti.
Lehekaitse parool tuleb keskkonnamuutujast STRUKTUUR_PAROOL (vaikimisi ilma paroolita).

Toimetamislehe mall:  python3 tools/loo_struktuur_xlsx.py --mall
Teeb faili toimeta/mall.xlsx: sama vormindus, kaitse ja kontrollid, aga ilma andmeteta. Toimetamisleht
kirjutab andmed selle sisse. Kui muudad siin faili ülesehitust, tee ka mall uuesti.
"""
import os, sys
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side, Protection
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.workbook.protection import WorkbookProtection

HERE = os.path.dirname(os.path.abspath(__file__))
MALL = '--mall' in sys.argv
ARGS = [a for a in sys.argv[1:] if a != '--mall']
SRC = ARGS[0] if ARGS else os.path.join(HERE, '..', 'andmed', 'struktuur.xlsx')
DST = ARGS[1] if len(ARGS) > 1 else os.path.join(HERE, '..', 'toimeta', 'mall.xlsx') if MALL else SRC
PAROOL = os.environ.get('STRUKTUUR_PAROOL') or None

ROWS = 400          # valmis vormindatud ridu struktuuris
SMALL = 60          # ridu väikestel lehtedel
HDR = 4             # päiserea number lehel "Struktuur"
FIRST, LAST = HDR + 1, HDR + ROWS

INK = '141218'
F_HDR = Font(bold=True, color='FFFFFF'); P_HDR = PatternFill('solid', fgColor=INK)
P_LOCK = PatternFill('solid', fgColor='EFEDF2'); F_LOCK = Font(color='55515C', italic=True)
P_EDIT = PatternFill('solid', fgColor='FFFFFF')
THIN = Side(style='thin', color='D6D3DC'); BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
P_BAD = PatternFill('solid', fgColor='F9D5D5'); F_BAD = Font(color='9B1C1C', bold=True)
P_OK = PatternFill('solid', fgColor='DCF2E6'); F_OK = Font(color='166534', bold=True)
UNLOCK = Protection(locked=False); LOCK = Protection(locked=True)


IGNORE = ('kontroll', 'ülemus on', 'id')
HEAD_ROW = {}


def read_table(ws):
    rows = [[c for c in r] for r in ws.iter_rows(values_only=True)]
    h = next(i for i, r in enumerate(rows) if sum(1 for c in r if c not in (None, '')) >= 2)
    head = [str(c or '').strip().lower() for c in rows[h]]
    HEAD_ROW[ws.title.strip().lower()] = h + 1
    out = []
    for n, r in enumerate(rows[h + 1:]):
        d = {k: ('' if v is None else v) for k, v in zip(head, r)}
        d['_pos'] = n   # rea asukoht päise all: automaatne ID ("koht-<rida>") sõltub sellest
        # Rida, kus on alles ainult ID (sisu tühjendatud), loetakse tühjaks.
        if any(str(d.get(k, '')).strip() for k in head if k not in IGNORE):
            out.append(d)
    return out


src = load_workbook(SRC, data_only=True)   # valemite asemel nende väärtused (nt automaatne ID)
S = {ws.title.strip().lower(): read_table(ws) for ws in src.worksheets if ws.title.strip().lower() != 'juhend'}

# Osakonnal on lühinimi (püsiv, Struktuuri lehe rippmenüüs) ja pealkiri (lehel nähtav, muudetav).
# Vanemas failis oli ainult "Nimi": lühinimi tuletatakse ja Struktuuri lehe osakonnad viiakse lühinimele.
VANAD_LUHINIMED = {'juhtkond': 'Juhtkond', 'finants': 'Finants', 'kvaliteet': 'Kvaliteet', 'muuk': 'Müük',
                   'personal': 'Personal', 'tootmine': 'Tootmine', 'turundus': 'Turundus'}
to_short = {}
for d in S['osakonnad']:
    d['pealkiri'] = d.get('pealkiri') or d.get('nimi', '')
    if not str(d.get('lühinimi', '')).strip():
        d['lühinimi'] = VANAD_LUHINIMED.get(str(d.get('id', '')).lower(), d['pealkiri'])
    for k in (d['pealkiri'], d['lühinimi']):
        if str(k).strip():
            to_short[str(k).strip().lower()] = d['lühinimi']
for row in S['struktuur']:
    row['osakond'] = to_short.get(str(row.get('osakond', '')).strip().lower(), row.get('osakond', ''))

roles = list(dict.fromkeys(str(x['roll']).strip() for x in S['töökeskkond'] if str(x.get('roll', '')).strip()))
if MALL:   # alles jäävad ainult rollide loend, rida "Juhtkond" ja seadete nimed
    S['struktuur'], S['lühendid'], S['töökeskkond'] = [], [], []
    S['osakonnad'] = [d for d in S['osakonnad'] if str(d.get('id', '')).lower() == 'juhtkond']
    for d in S['seaded']:
        d['väärtus'] = ''

wb = Workbook()
# NB! Exceli lehekaitses tähendab True "keelatud". Lubatud on ainult valgete lahtrite muutmine,
# reakõrguse muutmine ja filtreerimine. Ridu lisada/kustutada ja sortida ei saa: kontrollvalemid ja
# automaatsed ID-d sõltuvad rea asukohast.
protect_kw = dict(sheet=True, formatCells=True, formatColumns=True, formatRows=False, insertColumns=True,
                  insertRows=True, insertHyperlinks=True, deleteColumns=True, deleteRows=True, sort=True,
                  autoFilter=False, pivotTables=True, objects=True, scenarios=True,
                  selectLockedCells=False, selectUnlockedCells=False)


def protect(ws):
    ws.protection.set_password(PAROOL) if PAROOL else None
    for k, v in protect_kw.items():
        setattr(ws.protection, k, v)


def header(ws, row, cols):
    for i, (name, width, editable) in enumerate(cols, 1):
        c = ws.cell(row, i, name)
        c.font = F_HDR; c.fill = P_HDR; c.alignment = Alignment(vertical='center', wrap_text=True); c.protection = LOCK
        ws.column_dimensions[c.column_letter].width = width
    ws.row_dimensions[row].height = 30


def style_body(ws, first, last, cols):
    for r in range(first, last + 1):
        for i, (_, _, editable) in enumerate(cols, 1):
            c = ws.cell(r, i)
            c.border = BORDER
            if editable:
                c.fill = P_EDIT; c.protection = UNLOCK
            else:
                c.fill = P_LOCK; c.font = F_LOCK; c.protection = LOCK


# ── Juhend ──
wj = wb.active; wj.title = 'Juhend'
guide = [
    ('Organisatsiooni struktuur – juhend', 'title'),
    ('', None),
    ('See fail on avaliku struktuurilehe ainus andmeallikas. Lehel näidatakse täpselt seda, mis siin kirjas on.', None),
    ('Kui oled muudatused teinud: vaata, et lehe „Struktuur“ olekurida oleks ROHELINE, salvesta fail ja saada see Tarmo Kõuhknale. Tema paneb selle lehele üles.', None),
    ('Faili nime ja lehtede nimesid ära muuda.', None),
    ('', None),

    ('Põhireeglid', 'h'),
    ('• Muuta saab ainult VALGEID lahtreid. Hallid lahtrid täidetakse ise või on lukus.', None),
    ('• Lehe „Struktuur“ ülaosas on olekurida: roheline = kogu fail on korras, punane = vigade arv ja millisel lehel need on.', None),
    ('• Igal lehel on esimene veerg „Kontroll“: ✔ tähendab, et rida on korras; punane tekst ütleb, mis on valesti (selgitused allpool).', None),
    ('• Ridu lisada, kustutada ega sortida ei saa – nii jäävad kontrollid paika. Uus rida läheb esimesele tühjale reale; rea eemaldamiseks tühjenda selle valged lahtrid (Delete).', None),
    ('• Filtreerida saab: päiserea noolest saad näiteks näidata ainult ühe osakonna ridu.', None),
    ('• Järjekord: read näidatakse lehel samas järjekorras nagu tabelis. Uus ametikoht tuleb oma ülemuse alla viimaseks, uus osakond osakondade lõppu.', None),
    ('', None),

    ('Ametikohad (leht „Struktuur“)', 'h'),
    ('Inimene vahetub samal ametikohal:  kirjuta uus nimi ja e-post vana asemele. Alluvad jäävad selle ametikoha alla.', None),
    ('Ametinimetus muutub:  paranda veerus „Amet“.', None),
    ('Keegi liigub teise juhi alla:  vali tema real uus Ülemus rippmenüüst.', None),
    ('Inimene jääb vanemapuhkusele:  kirjuta veergu „Märkus“ vanemapuhkusel (rippmenüüst). Tagasi tulles kustuta.', None),
    ('Koht jääb vabaks:  kustuta nimi ja e-post, kirjuta veergu „Märkus“ vakantne.', None),
    ('Uus ametikoht:', None),
    ('1) mine tabeli lõppu esimesele tühjale reale;', 'sub'),
    ('2) vali Ülemus rippmenüüst – veerg „Ülemus on“ näitab kohe, kelle valisid;', 'sub'),
    ('3) vali Osakond rippmenüüst;', 'sub'),
    ('4) kirjuta Amet, Nimi ja E-post (vajadusel Arv ja märkused). Ametikoha kood tekib ise (nt koht-63).', 'sub'),
    ('Kui uue koha alla tuleb omakorda keegi, vali tema reale ülemuseks uue koha kood (nt koht-63).', 'sub'),
    ('Ametikoht kaob:  vali selle rea valged lahtrid ja vajuta Delete. Rida jääb tühjaks ja lehel seda ei näidata.', None),
    ('Kui sellele kohale allus keegi, muutub nende rida punaseks („✖ Ülemust pole“) – vali neile uus ülemus.', 'sub'),
    ('Ametikoht liigub teise osakonda:  vali uus Osakond. Kui tal on alluvaid, muuda ka nende osakond – muidu jäävad nad vanasse osakonda.', None),
    ('Grupirida (nt Kokk, Mehaanik):  Amet, Arv (nt 2) ja Nimi – mitu nime komaga eraldatult. Kui nimesid ei näidata, jäta Nimi tühjaks.', None),
    ('', None),

    ('Osakonnad (leht „Osakonnad“)', 'h'),
    ('Igal osakonnal on kaks nime: Lühinimi (nt Tootmine) on Struktuuri lehe rippmenüüs ja lukus; Pealkiri (nt Tootmisosakond) on see, mis lehel näha.', None),
    ('Osakonna ümbernimetamine:  muuda ainult veergu „Pealkiri“. Struktuuri lehel ei pea midagi muutma.', None),
    ('Osakonna värv:  muuda veergu „Värv“ (kujul #RRGGBB, nt #3B82F6).', None),
    ('Osakonna juht vahetub:  muuda lehel „Struktuur“ juhi real Nimi ja E-post.', None),
    ('Uus osakond:', None),
    ('1) lehel „Osakonnad“ täida esimesel tühjal real Lühinimi, Pealkiri ja Värv (kontrollis on „✔ Tühi“, kuni osakonnas pole ühtegi rida);', 'sub'),
    ('2) lehel „Struktuur“ lisa osakonna juhi rida: Ülemus = tegevjuht, Osakond = uue osakonna lühinimi;', 'sub'),
    ('3) lisa juhi alluvad (Ülemus = juhi kood, Osakond = sama lühinimi).', 'sub'),
    ('Osakonna päises näidatakse selle osakonna juhti – inimest, kelle ülemus on väljaspool osakonda (tavaliselt tegevjuht).', 'sub'),
    ('Osakond kaob:  vii selle ametikohad teise osakonda või tühjenda need ridad, seejärel tühjenda lehel „Osakonnad“ selle osakonna Pealkiri ja Värv (lukus lühinimi jääb alles, aga lehel osakonda enam ei näidata).', None),
    ('Rida „Juhtkond“ ei ole osakond: sinna kuuluvad tegevjuht ja otse talle alluvad staabirollid (nt arendusjuht). Muuta saab ainult selle värvi.', None),
    ('', None),

    ('Veerud lehel „Struktuur“', 'h'),
    ('Ülemus – ülemuse ametikoha kood rippmenüüst (nt muugijuht). Kood on ametikoha püsiv tunnus: kui ülemuse nimi või amet muutub, jäävad alluvad ikka õige inimese alla. Ainult tegevjuhil on tühi.', None),
    ('Ülemus on – näitab valitud ülemuse ametit ja nime (täidetakse ise).', None),
    ('Osakond – osakonna lühinimi rippmenüüst.', None),
    ('Amet – ametinimetus. Lehel saavad lühendid (nt VTL, NAV) automaatselt selgituse lehelt „Lühendid“.', None),
    ('Nimi – inimene.  E-post – tööaadress; kui see on täidetud, avab nimele klõpsamine lehel e-kirja.', None),
    ('Arv – grupirea inimeste arv (nt Kokk 2); üksikametikohal tühi.', None),
    ('Ameti märkus – näidatakse ameti järel sulgudes (nt kastipesu ja abitööd). Sõna teenusena muudab rea halliks (sisseostetud teenus).', None),
    ('Märkus – näidatakse nime järel sulgudes (nt vanemapuhkusel, vakantne).', None),
    ('Otsingusõnad – lisasõnad, millega lehe otsing rea leiab (nt laojuhataja).', None),
    ('', None),

    ('Muud lehed', 'h'),
    ('Lühendid – lühend ja selgitus. Lehel näeb selgitust, kui viia hiir lühendi peale; selgitused on ka jaluses ja otsing leiab rea ka selgituse järgi.', None),
    ('Töökeskkond – jaluse kontaktid. Roll vali rippmenüüst; sama rolliga inimesed näidatakse ühes reas. E-post võib jääda tühjaks – siis võetakse see lehelt „Struktuur“ sama nime järgi.', None),
    ('Uut rolli (rühma) saab lisada ainult Tarmo.', 'sub'),
    ('Seaded – päise alapealkiri ja andmete seis (nt 01/2027). Uuenda andmete seisu, kui saadad uue versiooni.', None),
    ('', None),

    ('Mida kontrolli teated tähendavad', 'h'),
    ('✖ Vali ülemus – rida vajab ülemust (tühi on lubatud ainult tegevjuhil ja juhtkonnal).', None),
    ('✖ Ülemust pole – valitud ülemuse rida on tühjaks tehtud või puudub. Vali uus ülemus.', None),
    ('✖ Ülemus ise – rida on valitud iseenda ülemuseks. Vali teine ülemus.', None),
    ('✖ Vali osakond – osakonda pole lehel „Osakonnad“. Vali rippmenüüst.', None),
    ('✖ Amet puudub – kirjuta ametinimetus.', None),
    ('✖ Vale e-post – aadress peab olema kujul nimi@saarioinen.ee, ilma tühikuteta.', None),
    ('✖ Arv vale – arv peab olema täisarv (nt 3).', None),
    ('✖ ID kordub – kahel real on sama kood. Seda ei tohiks juhtuda – anna Tarmole teada.', None),
    ('✖ Lisa lühinimi / ✖ Lisa pealkiri / ✖ Vale värv – lehel „Osakonnad“ on vaja lühinime, pealkirja ja värvi kujul #RRGGBB.', None),
    ('✖ Kordub – sama lühinimi (osakond) või sama lühend on kahel real.', None),
    ('✖ Lisa lühend / ✖ Lisa selgitus – lehel „Lühendid“ on vaja mõlemat.', None),
    ('✖ Vali roll / ✖ Nimi puudub – lehel „Töökeskkond“ vali roll rippmenüüst ja kirjuta nimi.', None),
    ('✔ Tühi – osakond on olemas, aga selles pole veel ühtegi rida; lehel seda ei näidata.', None),
    ('Olekurea teade „Täpselt ühel real peab Ülemus olema tühi“ – ülemus on puudu mitmel real või on see tegevjuhi reale lisatud.', None),
    ('', None),
    ('NB! Leht on avalik: lisa ainult nimi, amet ja tööaadress. Ära lisa telefoninumbreid, isikukoode ega muid isikuandmeid.', 'warn'),
]
for i, (t, kind) in enumerate(guide, 1):
    c = wj.cell(i, 1, t); c.alignment = Alignment(wrap_text=True, vertical='top')
    if kind == 'title': c.font = Font(bold=True, size=16)
    elif kind == 'h': c.font = Font(bold=True, size=12)
    elif kind == 'warn': c.font = Font(bold=True, color='9B1C1C')
    elif kind == 'sub': c.alignment = Alignment(wrap_text=True, vertical='top', indent=2)
wj.column_dimensions['A'].width = 130
wj.sheet_view.showGridLines = False
protect(wj)

# ── Struktuur ──
ws = wb.create_sheet('Struktuur')
cols = [('Kontroll', 15, False), ('ID', 20, False), ('Ülemus', 26, True), ('Ülemus on', 34, False),
        ('Osakond', 30, True), ('Amet', 32, True), ('Nimi', 26, True), ('E-post', 30, True), ('Arv', 7, True),
        ('Ameti märkus', 22, True), ('Märkus', 18, True), ('Otsingusõnad', 26, True)]
COL = {name: chr(65 + i) for i, (name, _, _) in enumerate(cols)}
header(ws, HDR, cols)
style_body(ws, FIRST, LAST, cols)

A, B, E, F, G, H, I = COL['ID'], COL['Ülemus'], COL['Osakond'], COL['Amet'], COL['Nimi'], COL['E-post'], COL['Arv']
ID_RNG = f'${A}${FIRST}:${A}${LAST}'
DATA = lambda r: f'{B}{r},{E}{r}:{COL["Otsingusõnad"]}{r}'   # täidetavad veerud, ilma ID-ta
AMET_RNG = f'${F}${FIRST}:${F}${LAST}'
# Sama paigutusega lähtefaili read jäävad oma kohale, et automaatsed ID-d (koht-<rida>) ei korduks.
S_POS = HEAD_ROW.get('struktuur') == HDR
key = {'ID': 'id', 'Ülemus': 'ülemus', 'Osakond': 'osakond', 'Amet': 'amet', 'Nimi': 'nimi', 'E-post': 'e-post',
       'Arv': 'arv', 'Ameti märkus': 'ameti märkus', 'Märkus': 'märkus', 'Otsingusõnad': 'otsingusõnad'}
for n, row in enumerate(S['struktuur']):
    r = FIRST + (row['_pos'] if S_POS else n)
    for name, k in key.items():
        v = row.get(k, '')
        if name == 'Arv' and str(v).strip():
            v = int(float(v))
        ws[f'{COL[name]}{r}'] = v if v != '' else None

for r in range(FIRST, LAST + 1):
    a, b, e, f, h, i = (f'{x}{r}' for x in (A, B, E, F, H, I))
    filled = f'COUNTA({DATA(r)})>0'
    ws[f'{COL["Kontroll"]}{r}'] = (
        f'=IF(NOT({filled}),"",'
        f'IF(COUNTIF({ID_RNG},{a})>1,"✖ ID kordub",'
        f'IF(AND(TRIM({b})="",{e}<>"Juhtkond"),"✖ Vali ülemus",'
        f'IF(AND(TRIM({b})<>"",COUNTIFS({ID_RNG},{b},{AMET_RNG},"<>")=0),"✖ Ülemust pole",'
        f'IF(AND({b}<>"",{b}={a}),"✖ Ülemus ise",'
        f'IF(COUNTIF(Osakonnad!$C$2:$C${SMALL + 1},{e})=0,"✖ Vali osakond",'
        f'IF(TRIM({f})="","✖ Amet puudub",'
        f'IF(AND({h}<>"",OR(ISERROR(FIND("@",{h})),ISNUMBER(FIND(" ",TRIM({h}))))),"✖ Vale e-post",'
        f'IF(AND({i}<>"",NOT(ISNUMBER({i}))),"✖ Arv vale",'
        f'"✔")))))))))')
    if ws[a].value in (None, ''):
        # Uuel real tekib ID ise, kui reale midagi kirjutatakse. Read ei liigu (lisada/kustutada ei saa),
        # seega jääb ID püsivaks.
        ws[a] = f'=IF(COUNTA({DATA(r)})=0,"","koht-"&ROW())'
    ws[f'{COL["Ülemus on"]}{r}'] = (
        f'=IF(TRIM({b})="","",IFERROR(IF(INDEX(${F}${FIRST}:${F}${LAST},MATCH({b},{ID_RNG},0))="","?",INDEX(${F}${FIRST}:${F}${LAST},MATCH({b},{ID_RNG},0)))'
        f'&IF(INDEX(${G}${FIRST}:${G}${LAST},MATCH({b},{ID_RNG},0))="",""," – "&INDEX(${G}${FIRST}:${G}${LAST},MATCH({b},{ID_RNG},0))),"?"))')

K = COL['Kontroll']
KR = f'{K}{FIRST}:{K}{LAST}'
ws.merge_cells(f'A1:{COL["Otsingusõnad"]}1'); ws.merge_cells(f'A2:{COL["Otsingusõnad"]}2')
ws['A1'] = 'Organisatsiooni struktuur · muuda ainult valgeid lahtreid · juhend on lehel „Juhend“'
ws['A1'].font = Font(bold=True, size=13)
roots = f'SUMPRODUCT((LEN(TRIM({B}{FIRST}:{B}{LAST}))=0)*(LEN(TRIM({F}{FIRST}:{F}{LAST}))>0))'
SR = f'$A$2:$A${SMALL + 1}'
cnt = {'Struktuur': f'COUNTIF({KR},"✖*")', 'Osakonnad': f'COUNTIF(Osakonnad!{SR},"✖*")',
       'Lühendid': f'COUNTIF(Lühendid!{SR},"✖*")', 'Töökeskkond': f'COUNTIF(Töökeskkond!{SR},"✖*")'}
total = '(' + '+'.join(cnt.values()) + ')'
where = '&'.join(f'IF({c}>0,"{n}: "&{c}&"  ","")' for n, c in cnt.items())
ws['A2'] = (f'=IF({total}>0,"✖ Vigu kokku "&{total}&" – vaata veergu Kontroll.  "&{where},'
            f'IF({roots}<>1,"✖ Täpselt ühel real (tegevjuht) peab Ülemus olema tühi – praegu "&{roots},'
            f'"✔ Kõik korras – salvesta ja saada fail Tarmole"))')
ws['A2'].font = Font(bold=True, size=12); ws.row_dimensions[2].height = 24
for c in ('A1', 'A2'):
    ws[c].protection = LOCK; ws[c].alignment = Alignment(vertical='center')
ws.conditional_formatting.add('A2', FormulaRule(formula=['LEFT($A$2,1)="✖"'], fill=P_BAD, font=F_BAD))
ws.conditional_formatting.add('A2', FormulaRule(formula=['LEFT($A$2,1)="✔"'], fill=P_OK, font=F_OK))
ws.conditional_formatting.add(KR, FormulaRule(formula=[f'LEFT({K}{FIRST},1)="✖"'], fill=P_BAD, font=F_BAD))
ws.conditional_formatting.add(KR, FormulaRule(formula=[f'{K}{FIRST}="✔"'], font=F_OK))
ws.conditional_formatting.add(f'{B}{FIRST}:{B}{LAST}', FormulaRule(
    formula=[f'AND(TRIM({B}{FIRST})<>"",COUNTIF({ID_RNG},{B}{FIRST})=0)'], fill=P_BAD))
ws.conditional_formatting.add(f'{A}{FIRST}:{A}{LAST}', FormulaRule(
    formula=[f'AND({A}{FIRST}<>"",COUNTIF({ID_RNG},{A}{FIRST})>1)'], fill=P_BAD))
ws.freeze_panes = f'{COL["ID"]}{FIRST}'
ws.column_dimensions[A].hidden = True   # ID on peidus: tekib ise ja on lukus, täitja ei pea seda nägema
ws.auto_filter.ref = f'A{HDR}:{COL["Otsingusõnad"]}{LAST}'

def dv(sheet, rng, **kw):
    v = DataValidation(allow_blank=True, showErrorMessage=True, showInputMessage=True, **kw)
    sheet.add_data_validation(v); v.add(rng)

dv(ws, f'{B}{FIRST}:{B}{LAST}', type='list', formula1=f'={ID_RNG}',
   promptTitle='Ülemus', prompt='Vali rippmenüüst ülemuse ametikoha kood. Kõrvalveerus „Ülemus on“ näed, kes see on.',
   errorTitle='Sellist ülemust pole', error='Vali ülemus rippmenüüst.')
dv(ws, f'{E}{FIRST}:{E}{LAST}', type='list', formula1=f'=Osakonnad!$C$2:$C${SMALL + 1}',
   promptTitle='Osakond', prompt='Vali osakond rippmenüüst.',
   errorTitle='Tundmatu osakond', error='Vali osakond rippmenüüst. Uue osakonna saab lisada lehel „Osakonnad“.')
dv(ws, f'{H}{FIRST}:{H}{LAST}', type='custom',
   formula1=f'AND(ISNUMBER(FIND("@",{H}{FIRST})),ISERROR(FIND(" ",{H}{FIRST})))',
   promptTitle='E-post', prompt='Tööaadress, nt eesnimi.perenimi@saarioinen.ee. Võib jääda tühjaks.',
   errorTitle='Vigane e-post', error='Kirjuta e-posti aadress kujul nimi@saarioinen.ee.')
dv(ws, f'{I}{FIRST}:{I}{LAST}', type='whole', operator='between', formula1='1', formula2='999',
   promptTitle='Arv', prompt='Ainult grupiridadel (nt Kokk 2). Üksikametikohal jäta tühjaks.',
   errorTitle='Vigane arv', error='Kirjuta täisarv 1 või suurem.')
m = DataValidation(type='list', formula1='"vanemapuhkusel,vakantne"', allow_blank=True, showErrorMessage=False,
                   showInputMessage=True, promptTitle='Märkus', prompt='Nt vanemapuhkusel või vakantne. Võid kirjutada ka muu teksti.')
ws.add_data_validation(m); m.add(f'{COL["Märkus"]}{FIRST}:{COL["Märkus"]}{LAST}')
protect(ws)

# ── väikesed lehed: veerg A "Kontroll" (lukus valem), seejärel andmeveerud ──
def small_sheet(title, cols, data, keys, check=None):
    if check:
        cols = [('Kontroll', 15, False)] + cols
    w = wb.create_sheet(title)
    header(w, 1, cols)
    style_body(w, 2, SMALL + 1, cols)
    off = 2 if check else 1
    for n, row in enumerate(data):
        for j, k in enumerate(keys):
            v = row.get(k, '')
            w.cell(2 + n, off + j, v if v != '' else None)
    if check:
        for r in range(2, SMALL + 2):
            w.cell(r, 1, '=' + check(r))
        rng = f'A2:A{SMALL + 1}'
        w.conditional_formatting.add(rng, FormulaRule(formula=['LEFT(A2,1)="✖"'], fill=P_BAD, font=F_BAD))
        w.conditional_formatting.add(rng, FormulaRule(formula=['LEFT(A2,1)="✔"'], font=F_OK))
    w.freeze_panes = 'A2'
    protect(w)
    return w

N1 = SMALL + 1
HEX = lambda c: f'AND(LEN({c})=7,LEFT({c},1)="#",ISNUMBER(HEX2DEC(MID({c},2,6))))'
EMAIL_BAD = lambda c: f'AND({c}<>"",OR(ISERROR(FIND("@",{c})),ISNUMBER(FIND(" ",TRIM({c})))))'

# Osakonnad: A Kontroll, B ID (peidus, lukus: sellest tulevad lingid #osakond), C Lühinimi (Struktuuri lehe
# rippmenüüs; olemasolevatel ridadel lukus), D Pealkiri (lehel nähtav, muudetav), E Värv
wo = small_sheet('Osakonnad', [('ID', 14, False), ('Lühinimi', 16, True), ('Pealkiri', 36, True), ('Värv', 12, True)],
                 S['osakonnad'], ['id', 'lühinimi', 'pealkiri', 'värv'], check=lambda r: (
    f'IF(COUNTA(D{r}:E{r})=0,"",'   # pealkiri ja värv tühjad = osakond eemaldatud (lühinimi on lukus)
    f'IF(TRIM(C{r})="","✖ Lisa lühinimi",'
    f'IF(COUNTIF($C$2:$C${N1},C{r})>1,"✖ Kordub",'
    f'IF(TRIM(D{r})="","✖ Lisa pealkiri",'
    f'IF(NOT({HEX(f"E{r}")}),"✖ Vale värv",'
    f'IF(AND(B{r}<>"juhtkond",COUNTIF(Struktuur!${E}${FIRST}:${E}${LAST},C{r})=0),"✔ Tühi",'
    f'"✔"))))))'))
wo.column_dimensions['B'].hidden = True   # ID: lukus ja peidus, uuele osakonnale tekib see lühinime järgi
for n, row in enumerate(S['osakonnad']):
    col = str(row.get('värv', '')).lstrip('#')
    if len(col) == 6:
        wo.cell(2 + n, 5).fill = PatternFill('solid', fgColor=col); wo.cell(2 + n, 5).font = Font(color='FFFFFF', bold=True)
    locked = [3] + ([4] if str(row.get('id', '')).lower() == 'juhtkond' else [])   # juhtkonnal saab muuta ainult värvi
    for c in locked:
        wo.cell(2 + n, c).protection = LOCK; wo.cell(2 + n, c).fill = P_LOCK; wo.cell(2 + n, c).font = F_LOCK
dv(wo, f'E2:E{N1}', type='custom', formula1=HEX('E2'),
   promptTitle='Värv', prompt='Värvikood kujul #RRGGBB, nt #3B82F6.', errorTitle='Vigane värv', error='Kirjuta värv kujul #RRGGBB, nt #3B82F6.')
dv(wo, f'C2:C{N1}', type='custom', formula1=f'COUNTIF($C$2:$C${N1},C2)=1',
   promptTitle='Lühinimi', prompt='Lühike nimi Struktuuri lehe rippmenüü jaoks, nt Logistika. Hiljem seda muuta ei saa.',
   errorTitle='Sama lühinimi', error='Selline osakond on juba olemas.')
dv(wo, f'D2:D{N1}', type='textLength', operator='lessThanOrEqual', formula1='60',
   promptTitle='Pealkiri', prompt='Osakonna nimi lehel, nt Logistikaosakond. Võid seda igal ajal muuta.')

small_sheet('Lühendid', [('Lühend', 12, True), ('Selgitus', 50, True)], S['lühendid'], ['lühend', 'selgitus'], check=lambda r: (
    f'IF(AND(TRIM(B{r})="",TRIM(C{r})=""),"",'
    f'IF(TRIM(B{r})="","✖ Lisa lühend",'
    f'IF(TRIM(C{r})="","✖ Lisa selgitus",'
    f'IF(COUNTIF($B$2:$B${N1},B{r})>1,"✖ Kordub","✔"))))'))

ROLE_LIST = '{' + ','.join(f'"{x}"' for x in roles) + '}'
wt = small_sheet('Töökeskkond', [('Roll', 28, True), ('Nimi', 26, True), ('E-post', 32, True)],
                 S['töökeskkond'], ['roll', 'nimi', 'e-post'], check=lambda r: (
    f'IF(COUNTA(B{r}:D{r})=0,"",'
    f'IF(ISNA(MATCH(TRIM(B{r}),{ROLE_LIST},0)),"✖ Vali roll",'
    f'IF(TRIM(C{r})="","✖ Nimi puudub",'
    f'IF({EMAIL_BAD(f"D{r}")},"✖ Vale e-post","✔"))))'))
dv(wt, f'B2:B{N1}', type='list', formula1='"' + ','.join(roles) + '"',
   promptTitle='Roll', prompt='Vali rippmenüüst. Sama rolliga inimesed näidatakse jaluses ühes reas.',
   errorTitle='Tundmatu roll', error='Vali roll rippmenüüst.')
dv(wt, f'D2:D{N1}', type='custom', formula1='AND(ISNUMBER(FIND("@",D2)),ISERROR(FIND(" ",D2)))',
   promptTitle='E-post', prompt='Võib jääda tühjaks: siis võetakse aadress lehelt „Struktuur“ sama nime järgi.',
   errorTitle='Vigane e-post', error='Kirjuta e-posti aadress kujul nimi@saarioinen.ee.')

wse = small_sheet('Seaded', [('Seade', 18, False), ('Väärtus', 50, True)], S['seaded'], ['seade', 'väärtus'])
for r in range(2, SMALL + 2):
    wse.cell(r, 2).number_format = '@'
for r in range(len(S['seaded']) + 2, SMALL + 2):
    wse.cell(r, 2).protection = LOCK; wse.cell(r, 2).fill = P_LOCK
for n, row in enumerate(S['seaded']):
    if str(row.get('seade', '')).lower() == 'andmete seis':
        dv(wse, f'B{2 + n}', type='textLength', operator='lessThanOrEqual', formula1='40',
           promptTitle='Andmete seis', prompt='Kuu ja aasta, mis näidatakse päises, nt 01/2027.')

wb.active = 1
wb.security = WorkbookProtection(lockStructure=True)
if PAROOL:
    wb.security.workbookPassword = PAROOL
wb.save(DST)
print('Salvestatud', DST, '·', len(S['struktuur']), 'rida')
