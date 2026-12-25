"""Perímetro de una solicitud de mensura, a partir de la tabla de linderos de un aviso cuyo CVE ya fue validado.

Se acepta una sola tabla numerada de corrido (L1, L2… o V1, V2…), sin lados que se crucen, cuya
superficie coincide con una declarada en el propio aviso. Todo lo demás queda para revisión.
"""
import re

from boletin_consenso import _HA, _NORTE, _PERTENENCIAS, _numero, limpiar, referencias

_CIFRA = r"(\d{1,3}(?:\.\d{3})+|\d{6,8})([.,]\d{1,3})?(?![\d]|[.,]\d)(?: ?\(?METROS\)?)?"
_EJE = r"[ :=.,;/()-]{0,4}(?:(?:COORDENADA )?(?:NORTE|ESTE|N|E)\b(?: ?\(?UTM\)?)?[ :=.,()-]{0,4})?"
_LINDERO = re.compile(
    r"\b(?:VERTICE |LINDERO |PUNTO |HITO )?(?:N° ?)?(L|V|LINDERO|VERTICE|HITO|H|P)?[ .-]{0,3}(\d{1,2})(?=[ :=.,;()-])(?: ?\([A-Z -]{1,12}\))?"
    + _EJE + _CIFRA + r"[ .,;/-]{0,3}(?:Y )?" + _EJE + _CIFRA)


def _orientacion(a, b, c):
    v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    return (v > 0) - (v < 0)


def _en_tramo(a, b, p):
    return min(a[0], b[0]) <= p[0] <= max(a[0], b[0]) and min(a[1], b[1]) <= p[1] <= max(a[1], b[1])


def _se_tocan(a, b, c, d):
    o = _orientacion(a, b, c), _orientacion(a, b, d), _orientacion(c, d, a), _orientacion(c, d, b)
    if o[0] != o[1] and o[2] != o[3]:
        return True
    return (o[0] == 0 and _en_tramo(a, b, c) or o[1] == 0 and _en_tramo(a, b, d)
            or o[2] == 0 and _en_tramo(c, d, a) or o[3] == 0 and _en_tramo(c, d, b))


def simple(v):
    """Un perímetro sin vértices repetidos ni lados que se crucen o se toquen fuera de sus extremos."""
    n = len(v)
    if n < 4 or len(set(v)) != n:
        return False
    lados = [(v[i], v[(i + 1) % n]) for i in range(n)]
    return not any(_se_tocan(*lados[i], *lados[j]) for i in range(n) for j in range(i + 2, n) if (i, j) != (0, n - 1))


def hectareas(v):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(v, v[1:] + v[:1]))) / 20_000


def manifestacion(texto, cve):
    """CVE con que se publicó la manifestación que se mensura, cuando el escrito acompaña una sola publicación."""
    citados = set(re.findall(r"\bCVE(?: CVE)? ?(?:N°)? ?:? ?(\d{7,8})\b(?!-)", limpiar(texto))) - {cve}
    return citados.pop() if len(citados) == 1 else None


def leer(texto):
    """(perímetro, None), (perímetro sin referencia, "sin_datum") o (None, motivo). El motivo nunca copia texto del documento."""
    s = limpiar(texto)
    if not re.search(r"\bMENSURA\b", s):
        return None, "acto_no_reconocido"
    tabla = []
    for m in _LINDERO.finditer(s):
        a, b = _numero(m[3], (m[4] or "").replace(".", ",")), _numero(m[5], (m[6] or "").replace(".", ","))
        if a < b:
            a, b = b, a
        if 3_000_000 <= a <= 8_100_000 and 90_000 <= b <= 910_000:
            tabla.append((int(m[2]), (b, a)))
    # Algunas tablas cierran repitiendo el primer lindero.
    if len(tabla) > 4 and tabla[-1] == tabla[0]:
        tabla.pop()
    if not tabla:
        return None, "sin_linderos"
    if [n for n, _ in tabla] != list(range(1, len(tabla) + 1)):
        return None, "linderos_no_correlativos"
    v = [p for _, p in tabla]
    if not simple(v):
        return None, "perimetro_no_simple"
    ha = hectareas(v)
    declaradas = {_numero(a, b) for a, b in _HA.findall(s)}
    declaradas |= {_numero(a, b) * _numero(c, d) for a, b, c, d in _PERTENENCIAS.findall(s)}
    if not any(abs(ha - d) <= 0.01 for d in declaradas):
        return None, "superficie_no_coincide"
    if not 0 < ha <= 5000:
        return None, "superficie_fuera_de_rango"
    datums, husos = referencias(s)
    medidas = dict(ha=round(ha, 2), vertices=[[round(e, 2), round(n, 2)] for e, n in v])
    if not datums:
        return medidas, "sin_datum"
    if len(datums) != 1 or "otro" in datums or len(husos) != 1 or not husos <= {18, 19} or _NORTE.search(s):
        return None, "referencia_no_admitida"
    return dict(datum=datums.pop(), huso=husos.pop(), **medidas), None
