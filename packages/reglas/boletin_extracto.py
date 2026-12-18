"""Parser de EXTRACTOS reales del Boletín Oficial de Minería (texto corrido).

Los avisos de pedimentos y manifestaciones que publica el Boletín no vienen como
"CAMPO: valor": son un extracto en prosa que redacta el secretario del juzgado,
con los elementos que exige el Código de Minería (arts. 34 y 45):

  "Juzgado de Letras y Garantía de Los Vilos, causa rol V-321-2026. ... VALLE
   ESCONDIDO SpA ... solicita concesión minera de exploración denominada
   "LEONOR 2" ... comuna de Los Vilos, provincia de Choapa ... Punto medio ...
   Norte 6.452.500,00 metros y Este 303.500,00 metros, Datum Provisorio
   Sudamericano La Canoa de 1956 ... Huso 19 ... lados de orientación Norte-Sur
   ... miden 2.000 metros ... Este-Oeste ... miden 1.000 metros ..."

Este módulo saca de ese texto: juzgado, rol, tipo de acto, nombre, titular,
comuna/provincia/región, punto (medio o de interés), datum, huso, lados N-S y
E-O, superficie y vértices si vienen. Con eso arma el RECTÁNGULO de la
solicitud y lo pasa a WGS84 con el juego de parámetros que usa SERNAGEOMIN.

Reglas (las mismas del parser B3):
- Nada se inventa. Sin punto + huso + datum reconocible, no hay geometría.
- Sin lados (ni vértices) se geolocaliza solo el punto, con la marca
  "sin_lados": el cruce lo trata como punto, no como área.
- Cada extracto lleva una confianza [0,1] y sus marcas (flags) para revisión.

La redacción cambia entre juzgados ("Norte: 6.452.500", "N= 6452500",
"coordenadas UTM Norte ... y Este ...", "1.000 metros por lado"...). Los patrones
de abajo cubren las variantes vistas; cada extracto que no calce queda en
revisión humana con la marca que corresponda, nunca con datos supuestos.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Optional

from pyproj import CRS, Transformer

# Mismo juego PSAD56→WGS84 que el catastro oficial (EPSG:1204, docs/datums.md).
SNGM_TOWGS84_PSAD56 = "-288,175,-376"
# SAD69 → WGS84 (EPSG:1864, parámetros IGM Chile continental).
TOWGS84_SAD69 = "-59,-11,-52"

_WGS84 = CRS.from_epsg(4326)

ESTE_MIN, ESTE_MAX = 90_000.0, 910_000.0
NORTE_MIN, NORTE_MAX = 5_600_000.0, 7_720_000.0

UMBRAL_AUTO = 0.75

PESOS = {
    "tipo_acto": 0.15,
    "nombre": 0.10,
    "rol": 0.10,
    "titular": 0.10,
    "comuna": 0.05,
    "punto": 0.25,
    "datum_huso": 0.10,
    "lados": 0.15,
}


@dataclass
class Extracto:
    texto: str = ""
    juzgado: Optional[str] = None
    rol: Optional[str] = None
    tipo_acto: Optional[str] = None  # pedimento | manifestacion | mensura | sentencia
    nombre: Optional[str] = None
    titular: Optional[str] = None
    comuna: Optional[str] = None
    provincia: Optional[str] = None
    region: Optional[str] = None
    fecha_presentacion: Optional[str] = None
    tipo_punto: Optional[str] = None  # medio | interes
    norte: Optional[float] = None
    este: Optional[float] = None
    datum: Optional[str] = None  # PSAD56 | SAD69 | WGS84
    huso: Optional[int] = None
    lado_ns_m: Optional[float] = None
    lado_eo_m: Optional[float] = None
    superficie_ha: Optional[float] = None
    vertices_utm: list[tuple[float, float]] = field(default_factory=list)  # (este, norte)
    lon: Optional[float] = None
    lat: Optional[float] = None
    poligono_wgs84: list[tuple[float, float]] = field(default_factory=list)  # (lon, lat), cerrado
    confianza: float = 0.0
    flags: list[str] = field(default_factory=list)

    @property
    def geolocalizable(self) -> bool:
        return self.lon is not None and self.lat is not None

    @property
    def tiene_area(self) -> bool:
        return len(self.poligono_wgs84) >= 4

    @property
    def estado_revision(self) -> str:
        return "auto_ok" if self.confianza >= UMBRAL_AUTO and self.tiene_area else "pendiente_revision"

    def como_dict(self) -> dict:
        d = {k: getattr(self, k) for k in (
            "juzgado", "rol", "tipo_acto", "nombre", "titular", "comuna", "provincia",
            "region", "fecha_presentacion", "tipo_punto", "norte", "este", "datum",
            "huso", "lado_ns_m", "lado_eo_m", "superficie_ha", "lon", "lat",
            "confianza", "flags")}
        d["estado_revision"] = self.estado_revision
        d["poligono_wgs84"] = self.poligono_wgs84
        return d


def sin_acentos(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def _plano(texto: str) -> str:
    """Una sola línea, sin cortes de palabra con guion y con espacios simples."""
    t = texto.replace("\u00ad", "")
    t = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", t)
    t = re.sub(r"\s+", " ", t)
    return t.strip()


def num_cl(raw: str) -> Optional[float]:
    """'6.452.500,00' → 6452500.0 · '6452500' → 6452500.0 · '303.500' → 303500.0.

    En los extractos el punto es separador de miles y la coma decimal. Un número
    con un solo punto y 3 decimales detrás ('303.500') es miles, no decimal.
    """
    s = raw.strip().replace(" ", "")
    if not s:
        return None
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        return None


_NUM = r"(\d{1,3}(?:[.\s]\d{3})+(?:,\d+)?|\d{5,7}(?:[.,]\d+)?)"
_LADO = r"(\d{1,2}(?:\.\d{3})+|\d{2,5})(?:,\d+)?"


def _buscar(pat: str, t: str, flags=re.I) -> Optional[re.Match]:
    return re.search(pat, t, flags)


def _tipo(tn: str) -> Optional[str]:
    if re.search(r"\b(solicita|pide)\b.{0,60}\bexploracion\b|\bpedimento\b", tn, re.I):
        return "pedimento"
    if re.search(r"\bmanifiest[ao]\b|\bmanifestacion\b|\bexplotacion\b", tn, re.I):
        return "manifestacion"
    if re.search(r"\bmensura\b", tn, re.I):
        return "mensura"
    if re.search(r"\bsentencia\b", tn, re.I):
        return "sentencia"
    return None


def _datum(tn: str) -> Optional[str]:
    if re.search(r"la canoa|psad\s*-?\s*56|provisorio sudamericano|sudamericano provisorio|1956", tn, re.I):
        return "PSAD56"
    if re.search(r"sad\s*-?\s*69|sudamericano de 1969|1969", tn, re.I):
        return "SAD69"
    if re.search(r"wgs\s*-?\s*84|sirgas", tn, re.I):
        return "WGS84"
    return None


def _crs(datum: str, huso: int) -> CRS:
    if datum == "PSAD56":
        return CRS.from_proj4(f"+proj=utm +zone={huso} +south +ellps=intl +towgs84={SNGM_TOWGS84_PSAD56} +units=m +no_defs")
    if datum == "SAD69":
        return CRS.from_proj4(f"+proj=utm +zone={huso} +south +ellps=aust_SA +towgs84={TOWGS84_SAD69} +units=m +no_defs")
    return CRS.from_proj4(f"+proj=utm +zone={huso} +south +datum=WGS84 +units=m +no_defs")


def a_wgs84(este: float, norte: float, datum: str, huso: int) -> tuple[float, float]:
    t = Transformer.from_crs(_crs(datum, huso), _WGS84, always_xy=True)
    return t.transform(este, norte)


def _rango_ok(este: Optional[float], norte: Optional[float]) -> bool:
    return (este is not None and norte is not None
            and ESTE_MIN <= este <= ESTE_MAX and NORTE_MIN <= norte <= NORTE_MAX)


def parsear_extracto(texto: str) -> Extracto:
    e = Extracto(texto=texto)
    t = _plano(texto)
    tn = sin_acentos(t)

    m = _buscar(r"(Juzgado de Letras[^,.;]*|[0-9]+[°º]?\s*Juzgado de Letras[^,.;]*|Juzgado[^,.;]{3,80})", t)
    if m:
        e.juzgado = m.group(1).strip()
    m = _buscar(r"\brol\s*(?:N[°º.]?\s*)?:?\s*([A-Z]{1,2}\s*-\s*\d{1,5}\s*-\s*\d{4})", tn)
    if m:
        e.rol = re.sub(r"\s+", "", m.group(1)).upper()

    e.tipo_acto = _tipo(tn)

    m = _buscar(r"denominad[ao]s?\s*[\"“”«']\s*([^\"“”»']{1,80}?)\s*[\"“”»']", t)
    if not m:
        m = _buscar(r"denominad[ao]s?\s+([A-ZÁÉÍÓÚÑ0-9][A-ZÁÉÍÓÚÑ0-9 ,/\-]{1,60}?)(?=,|\.| presentad| ubicad)", t)
    if m:
        e.nombre = m.group(1).strip().strip(",")

    m = _buscar(r"(?:publicar la siguiente solicitud|solicitud)\s*:\s*([^,]{3,120}?),\s*(?:RUT|R\.U\.T)", t)
    if not m:
        m = _buscar(r"([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ.&\- ]{2,100}?),\s*(?:RUT|R\.U\.T)", t)
    if not m:  # impresión de expediente OJV: "SOLIC. 78524757-4 JURIDICA NOMBRE"
        m = _buscar(r"SOLIC\.?\s+[\d.]{7,10}-[\dkK]\s+(?:JURIDICA|NATURAL)\s+(.+?)(?=\s+(?:Tabla|AP\.|SOLIC|ABG|$))", t)
    if m:
        e.titular = m.group(1).strip()

    m = _buscar(r"comuna de ([A-ZÁÉÍÓÚÑa-záéíóúñ ]{3,40}?)(?=,|\.| provincia| region| Región)", t)
    if m:
        e.comuna = m.group(1).strip()
    m = _buscar(r"provincia de ([A-ZÁÉÍÓÚÑa-záéíóúñ ]{3,40}?)(?=,|\.| region| Región)", t)
    if m:
        e.provincia = m.group(1).strip()
    m = _buscar(r"Regi[oó]n de(?:l| la| los)? ([A-ZÁÉÍÓÚÑa-záéíóúñ' ]{3,60}?)(?=[,.]|$)", t)
    if m:
        e.region = m.group(1).strip()
    m = _buscar(r"presentad[ao] (?:el|con fecha) (\d{1,2} de [a-záéíóú]+ de \d{4}|\d{1,2}[-/]\d{1,2}[-/]\d{4})", t)
    if m:
        e.fecha_presentacion = m.group(1)

    if re.search(r"punto de inter[eé]s", t, re.I):
        e.tipo_punto = "interes"
    elif re.search(r"punto medio", t, re.I):
        e.tipo_punto = "medio"

    # Punto: busca después de "punto medio" / "punto de interés" si existe.
    i0 = 0
    mp = re.search(r"punto (?:medio|de inter[eé]s)", tn, re.I)
    if mp:
        i0 = mp.start()
    zona = tn[i0:i0 + 600]
    mn = re.search(r"\bN(?:orte)?\s*[:=.]?\s*" + _NUM, zona, re.I)
    me = re.search(r"\bE(?:ste)?\s*[:=.]?\s*" + _NUM, zona, re.I)
    if mn and me:
        e.norte, e.este = num_cl(mn.group(1)), num_cl(me.group(1))

    e.datum = _datum(tn)
    m = _buscar(r"\bhuso\s*(?:N[°º.]?\s*)?(18|19)\b", tn) or _buscar(r"\bzona\s*(18|19)\b", tn)
    if m:
        e.huso = int(m.group(1))

    m = _buscar(r"Norte\s*-?\s*Sur[^;]{0,80}?mide[n]?\s*" + _LADO + r"\s*m", tn)
    if m:
        e.lado_ns_m = num_cl(m.group(1))
    m = _buscar(r"Este\s*-?\s*Oeste[^;]{0,80}?mide[n]?\s*" + _LADO + r"\s*m", tn)
    if m:
        e.lado_eo_m = num_cl(m.group(1))
    if e.lado_ns_m is None and e.lado_eo_m is None:
        m = _buscar(r"(?:cuadrado|lados?)[^.]{0,40}?de\s*" + _LADO + r"\s*m(?:etros)?\s*(?:por lado|cada uno)", tn)
        if m:
            e.lado_ns_m = e.lado_eo_m = num_cl(m.group(1))

    m = _buscar(r"(?:total de|superficie[^.]{0,30}?:?)\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,\d+)?\s*hect[aá]reas", tn)
    if m:
        e.superficie_ha = num_cl(m.group(1))

    for v in re.finditer(r"\b(NW|NE|SE|SW|NO|SO|V\d)\b\s*:?\s*N(?:orte)?\s*[:=]?\s*" + _NUM
                         + r"\s*[/;,y]?\s*E(?:ste)?\s*[:=]?\s*" + _NUM, tn):
        n, es = num_cl(v.group(2)), num_cl(v.group(3))
        if _rango_ok(es, n):
            e.vertices_utm.append((es, n))

    _geometria_y_confianza(e)
    return e


def _geometria_y_confianza(e: Extracto) -> None:
    flags: list[str] = []
    sc = 0.0
    if e.tipo_acto:
        sc += PESOS["tipo_acto"]
    else:
        flags.append("tipo_acto_no_reconocido")
    if e.nombre:
        sc += PESOS["nombre"]
    else:
        flags.append("nombre_ausente")
    if e.rol:
        sc += PESOS["rol"]
    else:
        flags.append("rol_ausente")
    if e.titular:
        sc += PESOS["titular"]
    else:
        flags.append("titular_ausente")
    if e.comuna:
        sc += PESOS["comuna"]
    else:
        flags.append("comuna_ausente")

    punto_ok = _rango_ok(e.este, e.norte)
    if punto_ok:
        sc += PESOS["punto"]
    elif e.este is None and e.norte is None:
        flags.append("punto_ausente")
    else:
        flags.append("punto_fuera_de_rango")

    dh_ok = e.datum is not None and e.huso in (18, 19)
    if dh_ok:
        sc += PESOS["datum_huso"]
    else:
        if e.datum is None:
            flags.append("datum_no_reconocido")
        if e.huso not in (18, 19):
            flags.append("huso_ausente")

    lados_ok = bool(e.lado_ns_m and e.lado_eo_m)
    if lados_ok or len(e.vertices_utm) >= 4:
        sc += PESOS["lados"]
    else:
        flags.append("sin_lados")

    if punto_ok and dh_ok:
        e.lon, e.lat = a_wgs84(e.este, e.norte, e.datum, e.huso)
        if len(e.vertices_utm) >= 4:
            anillo = e.vertices_utm[:4]
        elif lados_ok:
            hx, hy = e.lado_eo_m / 2.0, e.lado_ns_m / 2.0
            anillo = [(e.este - hx, e.norte + hy), (e.este + hx, e.norte + hy),
                      (e.este + hx, e.norte - hy), (e.este - hx, e.norte - hy)]
        else:
            anillo = []
        if anillo:
            e.poligono_wgs84 = [a_wgs84(x, y, e.datum, e.huso) for x, y in anillo]
            e.poligono_wgs84.append(e.poligono_wgs84[0])
        # Coherencia: superficie declarada vs lados.
        if lados_ok and e.superficie_ha:
            calc = e.lado_ns_m * e.lado_eo_m / 10_000.0
            if abs(calc - e.superficie_ha) > max(1.0, 0.02 * e.superficie_ha):
                flags.append("superficie_no_cuadra_con_lados")
                sc -= 0.10
    else:
        flags.append("no_geolocalizable")

    e.confianza = round(max(0.0, min(1.0, sc)), 4)
    e.flags = flags


def es_extracto_en_prosa(texto: str) -> bool:
    """True si el texto parece un extracto real (prosa), no 'CAMPO: valor'."""
    tn = sin_acentos(texto).lower()
    return bool(re.search(r"(solicita|manifiesta|pide).{0,200}concesion", tn, re.S)
                or re.search(r"punto (medio|de interes)", tn))


def separar_extractos(texto: str) -> list[str]:
    """Separa un PDF/edición con varios avisos en extractos individuales."""
    partes = re.split(r"\n\s*(?=EXTRACTO\b)|\n\s*(?=(?:\d+[°º]?\s*)?Juzgado de Letras)", texto)
    return [p for p in (x.strip() for x in partes) if p and es_extracto_en_prosa(p)]
