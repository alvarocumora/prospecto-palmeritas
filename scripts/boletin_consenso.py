"""Lectura por concordancia de un aviso cuyo CVE ya fue validado.

`review_bom_pdf` reconoce frases completas. Aquí se aceptan otras redacciones, pero solo cuando
todo el documento cuenta la misma historia: un único punto, un único par de lados y una superficie
declarada igual a su producto. Si algo sobra, falta o se contradice, el aviso queda para revisión.
"""
import re
import unicodedata
from datetime import date

NUM = r"(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d{1,8})(,\d{1,3})?(?![\d]|[.,]\d)"
# El Diario Oficial intercala cabecera y pie de página en medio de una frase.
_CORTE = re.compile(
    r"DIARIO OFICIAL DE LA REPUBLICA DE CHILE NUM\. [0-9.]+ .{1,900}?"
    r"INGRESE ESTE CODIGO EN EL SITIO WEB WWW\.DIARIOFICIAL\.CL ?")
_NS = r"NORTE(?: A | ?- ?| )SUR"
_EO = r"ESTE(?: A | ?- ?| )OESTE"
_ETIQUETA = r"(?: ?[:=.,]| COORDENADA| UTM)* ?"
# Una coordenada puede venir también en palabras antes del paréntesis con la cifra.
_PALABRAS = r"(?:[A-ZÑ ,]{0,120}\()?"
_PAR = re.compile(
    r"\bNORTE\b" + _ETIQUETA + _PALABRAS + NUM + r"\)?(?: METROS)?[ .,;:/-]{0,4}(?:Y |E )?(?:AL |UTM )?"
    r"\bEST(?:E|OS)\b" + _ETIQUETA + _PALABRAS + NUM)
_PAR_FINAL = re.compile(
    NUM + r"(?: METROS)? NORTE[ .,;]{0,3}(?:Y )?" + NUM + r"(?: METROS)? ESTE\b(?! ?-? ?OESTE| A OESTE)")
_FICHAS = re.compile(rf"(?P<ns>\b{_NS}\b)|(?P<eo>\b{_EO}\b)|{NUM}\)? METROS\b")
_HA = re.compile(NUM + r"\)? HECTAREAS?\b")
_PERTENENCIAS = re.compile(NUM + r"\)? PERTENENCIAS?(?: MINERAS)?,?(?: CON UNA SUPERFICIE)? DE " + NUM + r"\)? HECTAREAS?\b")
_FORMA = r"\b(?:CUADRADO|RECTANGULO)\b"
_OTRA_FORMA = re.compile(
    r"\b(?:POLIGONO|POLIGONAL|IRREGULAR|TRIANGULO|TRAPECIO|ROMBO|EXCLUYENDO|CON EXCLUSION|SE EXCLUYEN?|DESCONTANDO)\b")
_MESES = ("ENERO FEBRERO MARZO ABRIL MAYO JUNIO JULIO AGOSTO SEPTIEMBRE OCTUBRE NOVIEMBRE DICIEMBRE").split()
_UNIDADES = ("UNO DOS TRES CUATRO CINCO SEIS SIETE OCHO NUEVE DIEZ ONCE DOCE TRECE CATORCE QUINCE DIECISEIS "
             "DIECISIETE DIECIOCHO DIECINUEVE VEINTE VEINTIUNO VEINTIDOS VEINTITRES VEINTICUATRO VEINTICINCO "
             "VEINTISEIS VEINTISIETE VEINTIOCHO VEINTINUEVE TREINTA").split() + ["TREINTA Y UNO"]
_DIAS = {**{p: i + 1 for i, p in enumerate(_UNIDADES)}, "PRIMERO": 1, "UN": 1}


def _plano(texto):
    base = unicodedata.normalize("NFD", texto.upper())
    return " ".join("".join(c for c in base if not unicodedata.combining(c)).split())


def membrete(texto, cve):
    """Si las cabeceras y los pies de página son los del CVE pedido, aunque el escrito cite otras publicaciones."""
    s = _plano(texto)
    codigos = re.findall(r"\bBOLETIN OFICIAL DE MINERIA CVE (\d{5,10})\b", s) + re.findall(r"\bCVE (\d{5,10}) \| DIRECTOR\b", s)
    return bool(codigos) and set(codigos) == {cve}


def limpiar(texto):
    s = _plano(texto)
    s = s.replace("–", "-").replace("—", "-").replace("º", "°").replace("•", " ")
    s = re.sub(" +", " ", s)
    s = _CORTE.sub("", s)
    s = re.sub(r"\bU[.,]? ?T[.,]? ?M\b[.,]?", "UTM", s)
    # Miles con coma: «6.474,280,00» y «1.000. MTS» son erratas inequívocas del aviso impreso.
    s = re.sub(r"\b(\d\.\d{3}),(\d{3}),(\d\d)\b", r"\1.\2,\3", s)
    s = re.sub(r"(?<=\d)\.? ?(?:MTS?|M|METROS)\b\.?", " METROS", s)
    s = re.sub(r"(?<=\d)\.? ?(?:HAS?|HECTAREAS?)\b\.?", " HECTAREAS", s)
    s = re.sub(r"\bPARALELOGRAMO DE ANGULOS RECTOS\b", "RECTANGULO", s)
    return s


def _numero(entero, decimal):
    return float(entero.replace(".", "") + (decimal or "").replace(",", "."))


def _puntos(s):
    pares = [(_numero(m[1], m[2]), _numero(m[3], m[4])) for m in _PAR.finditer(s)]
    pares += [(_numero(m[1], m[2]), _numero(m[3], m[4])) for m in _PAR_FINAL.finditer(s)]
    return {(n, e) for n, e in pares}


def _lados(s):
    """Pares (norte-sur, este-oeste) escritos sin interrupción, en cualquiera de los órdenes usados."""
    fichas = []
    for m in _FICHAS.finditer(s):
        clase = "ns" if m["ns"] else "eo" if m["eo"] else "m"
        valor = None if clase != "m" else _numero(m[3], m[4])
        if valor is not None and valor > 50_000:  # Una coordenada, no un lado.
            clase = "otro"
        fichas.append((clase, valor, m.start(), m.end()))
    hallados = []
    for i in range(len(fichas) - 3):
        t = fichas[i:i + 4]
        clases = [f[0] for f in t]
        ejes = [j for j, c in enumerate(clases) if c in ("ns", "eo")]
        medidas = [j for j, c in enumerate(clases) if c == "m"]
        if len(ejes) != 2 or len(medidas) != 2 or clases[ejes[0]] == clases[ejes[1]]:
            continue
        # Eje-medida, medida-eje o eje-medida-medida-eje. Dos ejes o dos medidas en los extremos no se aparean.
        if (ejes, medidas) not in (([0, 2], [1, 3]), ([1, 3], [0, 2]), ([0, 3], [1, 2])):
            continue
        tramos = [s[a[3]:b[2]] for a, b in zip(t, t[1:])]
        if any(len(x) > 130 or re.search(r"\d|HECTAREAS", x) for x in tramos):
            continue
        medida = dict(zip((clases[j] for j in ejes), (t[j][1] for j in medidas)))
        hallados.append((i, medida["ns"], medida["eo"]))
    # La misma frase leída corrida una ficha puede cruzar ejes y medidas: ante la duda, no se elige.
    for (i, h, w), (j, h2, w2) in zip(hallados, hallados[1:]):
        if j - i < 4 and (h, w) != (h2, w2):
            return None
    return {(h, w) for _, h, w in hallados}


_NORTE = re.compile(r"\b(?:HUSO|ZONA)[ :]*\d+ ?°?,? ?(?:NORTE|N)\b(?! ?[:=]? ?\d)|\bHEMISFERIO NORTE\b")


def referencias(s):
    """Datums y husos nombrados en el documento, sin elegir entre ellos."""
    datums = set()
    if re.search(r"\bPSAD ?-?(?:19)?56\b|\bP\. ?S\. ?A\. ?D\.?|\bLA CANOA\b|\bPROVISORIO SUDAMERICANO\b", s):
        datums.add("PSAD56")
    if re.search(r"\bWGS ?-?(?:19)?84\b|\bW\. ?G\. ?S\.?", s):
        datums.add("WGS84")
    if re.search(r"\bSIRGAS|\bSAD ?-?\d\d|\bCHUA\b|\bNAD ?-?\d|\bITRF|\bSUDAMERICANO DE (?:REFERENCIA DE )?1969\b", s):
        datums.add("otro")
    husos = {int(a) for a in re.findall(
        r"\b(?:HUSO|ZONA)(?:(?: ?-| O| Y)? ?(?:HUSO|ZONA))?(?: UTM)?[ :,=.°N]{0,4}(\d{1,2})[A-Z]?\b", s)}
    husos |= {18 if a == "DIECIOCHO" else 19 for a in re.findall(r"\b(?:HUSO|ZONA) (DIECIOCHO|DIECINUEVE)\b", s)}
    # «Huso 19/18» o una letra que no sea S ni H no identifican una zona única.
    if re.search(r"\b(?:HUSO|ZONA)[ :,=.°N]{0,4}\d{1,2}(?:°? ?(?:/|Y|O|-|,) ?(?:HUSO |ZONA )?\d{1,2}\b(?![.,]\d)|[A-GI-RT-Z]\b)", s):
        husos.add(0)
    if not datums and re.search(r"\bDATUM\b", s):
        datums.add("otro")
    return datums, husos


def leer(texto, acto):
    """(rectángulo, None), (medidas sin referencia, "sin_datum") o (None, motivo). El motivo nunca copia texto."""
    s = limpiar(texto)
    if not re.search(r"\bPEDIMENTO\b" if acto == "pedimento" else r"\bMANIFESTACION\b", s):
        return None, "acto_no_reconocido"
    if (re.search(r"\bRECTIFICACION\b", s)
            or acto == "pedimento" and "PUNTO DE INTERES" in s and re.search(r"\bMANIFESTACION\b", s)
            or acto != "pedimento" and re.search(r"\bPUNTOS? MEDIOS?\b", s)):
        return None, "acto_ambiguo"
    # El Código solo admite paralelogramos de ángulos rectos (art. 28): basta que no se declare otra figura.
    if _OTRA_FORMA.search(s):
        return None, "forma_no_rectangular"
    puntos = _puntos(s)
    if not puntos:
        return None, "sin_coordenadas"
    lados = _lados(s)
    if not lados:
        return None, "lados_ambiguos" if lados is None else "sin_lados"
    hectareas = {_numero(a, b) for a, b in _HA.findall(s)}
    hectareas |= {_numero(a, b) * _numero(c, d) for a, b, c, d in _PERTENENCIAS.findall(s)}
    coinciden = {(h, w) for h, w in lados if h > 0 and w > 0 and h * w / 10_000 in hectareas}
    # Las pertenencias individuales también son rectángulos: manda el terreno completo.
    if coinciden:
        mayor = max(h * w for h, w in coinciden)
        coinciden = {(h, w) for h, w in coinciden if h * w == mayor}
        if any(h * w > mayor for h, w in lados):
            return None, "superficie_no_coincide"
    if len(coinciden) != 1:
        return None, "superficie_no_coincide" if not coinciden else "lados_multiples"
    h, w = coinciden.pop()
    ha = h * w / 10_000
    totales = {_numero(a, b) for a, b in re.findall(r"\b(?:TOTAL|TOTALIDAD)\b[A-Z :,]{0,30}? " + NUM + r"\)? HECTAREAS", s)}
    if totales - {ha}:
        return None, "superficie_no_coincide"
    if h % 1 or w % 1 or ha % 1 or not 0 < ha <= 5000:
        return None, "medidas_fuera_de_rango"
    # Los vértices del mismo rectángulo confirman el centro. Cualquier otro punto lo pone en duda.
    centros = [(n, e) for n, e in puntos
               if all((abs(n2 - n), abs(e2 - e)) in ((0, 0), (h / 2, w / 2)) for n2, e2 in puntos)]
    if len(centros) != 1:
        return None, "punto_multiple"
    # Las cifras valen como centro porque el aviso las declara así (art. 46). Un vértice suelto no lo es.
    if not re.search(r"\bPUNTOS? MEDIOS?\b|\bPUNTO DE INTERES\b|\bINTERSECCION DE LAS DIAGONALES\b", s):
        return None, "centro_no_declarado"
    if len(puntos) < 3 and re.search(r"\bVERTICES?\b|\bESQUINAS?\b", s):
        return None, "centro_no_declarado"
    n, e = (int(v + 0.5) for v in centros[0])
    if not (3_000_000 <= n <= 8_100_000 and 90_000 <= e <= 910_000):
        return None, "coordenada_fuera_de_rango"
    if len(set(re.findall(_FORMA, s))) == 1 and re.search(r"\bCUADRADO\b", s) and h != w:
        return None, "cuadrado_lados_distintos"
    medidas = dict(este=e, norte=n, ancho=int(w), alto=int(h), ha=int(ha))
    datums, husos = referencias(s)
    if not datums:  # Muchos avisos no lo dicen. Se conservan las cifras, nunca se supone la referencia.
        return medidas, "sin_datum"
    if len(datums) != 1 or "otro" in datums or len(husos) != 1 or not husos <= {18, 19} or _NORTE.search(s):
        return None, "referencia_no_admitida"
    # La banda H va de 40°S a 32°S y solo se usa con WGS84, igual que en la primera lectura.
    if re.search(r"\b(?:HUSO|ZONA)[ :,=.°N]{0,4}\d{1,2} ?H\b", s) and not (datums == {"WGS84"} and 5_580_000 <= n <= 6_440_000):
        return None, "referencia_no_admitida"
    return dict(datum=datums.pop(), huso=husos.pop(), **medidas), None


def _fecha(dia, mes, anio):
    try:
        d = int(dia) if dia.isdigit() else _DIAS[dia]
        a = 2000 + _DIAS[anio[8:]] if anio.startswith("DOS MIL ") else int(anio.replace(".", ""))
        return date(a, _MESES.index(mes) + 1, d)
    except (KeyError, ValueError):
        return None


_DIA = (r"(?P<d>\d{1,2}|[A-Z]+(?: Y UNO)?) DE (?P<m>" + "|".join(_MESES) + r") (?:DE|DEL)(?: ANO)? "
        r"(?P<a>20\d\d|2\.0\d\d|DOS MIL (?:TREINTA|VEINTI?[A-Z]+))")
_CERTIFICADO = re.compile(r"\bCERTIFI(?:CO|CA)\b(.{0,700})")
_ACCION = re.compile(r"\b(?:PRESENTAD[OA]|INGRES(?:AD[OA]|O)|RECIBID[OA]|RECEPCIONAD[OA]|SE PRESENTO|PRESENTACION)\b")


# El titular de la exploración que manifiesta o mensura pide que se le reconozca el día de su pedimento.
_INVOCADA = re.compile(r"\b(?:TENERSE|TENERLAS?|TENER|TENIDAS?|ENTENDERSE) (?:LA )?POR PRESENTADAS? (?:CON FECHA|EL(?: DIA)?|DESDE EL) "
                       + _DIA + r"(?=.{0,160}?\bPEDIMENTO\b)")


def tramite(texto, publicado):
    """Causa y día de presentación certificados por el tribunal. Sin titulares ni otros datos personales.

    `invocada` es la fecha del pedimento que el solicitante pide reconocer. La declara él, no el tribunal.
    """
    s = limpiar(texto)
    datos = {}
    # La concesión de exploración que se invoca es una causa anterior: solo cuenta el encabezado de la actuación.
    causas = set(re.findall(r"\bCAUSA ROL ?: ?V ?- ?([1-9]\d{0,6}) ?- ?(20\d\d)\b", s))
    if len(causas) == 1:
        datos["causa"] = "V-{}-{}".format(*next(iter(causas)))
        juzgados = {re.sub(r"\bGAR\. ?", "GARANTIA ", j).strip(" .") for j in
                    re.findall(r"\bJUZGADO ?: ?((?:\d{1,2}° ?)?JUZGADO DE LETRAS[A-Z .°]{0,60}?)\.? CAUSA ROL\b", s)}
        if len(juzgados) == 1:
            datos["juzgado"] = juzgados.pop()
    fechas = set()
    for m in _CERTIFICADO.finditer(s):
        accion = _ACCION.search(m[1])
        # Lejos de la acción, la fecha ya es la de la firma del certificado.
        dia = accion and re.search(_DIA, m[1][accion.start():accion.start() + 190])
        if dia:
            fechas.add(_fecha(dia["d"], dia["m"], dia["a"]))
        envio = re.search(r"\bFECHA ENVIO ?: ?(\d\d)/(\d\d)/(20\d\d)\b", m[1])
        if envio:
            try:
                fechas.add(date(int(envio[3]), int(envio[2]), int(envio[1])))
            except ValueError:
                fechas.add(None)
    if len(fechas) == 1:
        f = fechas.pop()
        # Se publica dentro de los meses siguientes; una fecha fuera de ese lapso es de otro acto.
        if f and 0 <= (publicado - f).days <= 400:
            datos["presentado"] = f.isoformat()
    invocadas = {_fecha(m["d"], m["m"], m["a"]) for m in _INVOCADA.finditer(s)}
    if len(invocadas) == 1:
        f = invocadas.pop()
        # La concesión de exploración dura a lo más unos años: una fecha más antigua es de otro acto.
        if f and 0 < (publicado - f).days <= 10 * 366 and f.isoformat() < datos.get("presentado", "9"):
            datos["invocada"] = f.isoformat()
    return datos
