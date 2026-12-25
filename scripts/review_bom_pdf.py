"""Revisión local de pedimentos. Coordenadas de cuadrícula, nunca GeoJSON geográfico."""
import argparse
import json
import re
import unicodedata
from pathlib import Path


# Match the entire token before interpreting Chilean punctuation. Invalid fractions
# or separators in one of the measurements cannot be dropped to make it fit.
NUMBER = r"(?<![\w.,+/-])([0-9.,+/-]{1,24})"
NS = r"\bNORTE(?: A | *- *| )SUR\b"
EW = r"\bESTE(?: A | *- *| )OESTE\b"
# A published format gives metres only after northing. Use this narrow form
# for manual review. It must never make a document eligible for the map.
EAST_WITHOUT_UNIT = re.compile(
    r"\bCOORDENADAS UTM DEL PUNTO MEDIO SON LAS SIGUIENTES: "
    r"NORTE \d\.\d{3}\.\d{3},00 METROS Y ESTE \d{3}\.\d{3},00(?=\. POR LO TANTO\b)"
)


def integer(token):
    if not re.fullmatch(r"(?:[0-9]{1,3}(?:\.[0-9]{3}){1,2}|[0-9]{1,8})(?:,0{1,6})?", token):
        return None
    return int(token.split(",")[0].replace(".", ""))


def one(s, *patterns):
    hits = [m for pattern in patterns for m in re.finditer(pattern, s)]
    if len(hits) != 1:
        return None
    m = hits[0]
    if re.search(r"[\d+\-] $", s[max(0, m.start(1) - 2):m.start(1)]):
        return None
    return integer(m[1])


def coordinate(s, axis):
    return one(
        s,
        rf"\b{axis}(?: *[:=] *| )" + NUMBER + r" METROS\b",
        NUMBER + rf" METROS {axis}\b(?! *[:=\-]| A (?:SUR|OESTE)\b| \d)",
    )


def side_patterns(axis):
    return (
        axis + r"(?: UTM)? (?:MEDIRAN|MIDEN|DE) " + NUMBER + r" METROS\b",
        NUMBER + r" METROS (?:DE LARGO )?(?:EN EL SENTIDO|(?:EN|DE) ORIENTACION(?: UTM)?|"
        r"(?:LOS )?LADOS (?:ORIENTADOS(?: DE)?|DE)) " + axis,
    )


def side(s, axis):
    return one(s, *side_patterns(axis))


def side_issue(s, axis, label):
    count = sum(1 for pattern in side_patterns(axis) for _ in re.finditer(pattern, s))
    return label + ("_no_reconocido" if count == 0 else "_multiple" if count > 1 else "_invalido")


def area(s, square):
    mentions = list(re.finditer(NUMBER + r" HECTAREAS\b", s))
    if not mentions:
        return None
    values = {integer(m[1]) for m in mentions}
    if len(values) != 1:
        return None
    for m in mentions:
        prefix = s[max(0, m.start() - 35):m.start()]
        if re.search(r"[\d+\-] $", prefix):
            return None
        if len(mentions) > 1 and not re.search(r"\b(?:SUPERFICIE|AREA) (?:TOTAL )?(?:DE )?$", prefix):
            if not (square and prefix.endswith(" DE ")):
                return None
    return values.pop()


def normalize(s):
    s = re.sub(r"\bU\.? *T\.? *M\.?(?![A-Z])", "UTM", s.replace("–", "-").replace("—", "-"))
    s = re.sub(r"\bPUNTO MEDIO (?:YA INDICADO|SENALADO)\b", "REFERENCIA ANTERIOR", s)
    # A center explicitly referring back to the previously stated midpoint is
    # not a new coordinate declaration. Only accept a complete relationship
    # ending a clause; unqualified mentions still require manual review.
    s = re.sub(r"\b((?:CENTRADO|CENTRADA|CENTRO) EN EL )PUNTO MEDIO "
               r"(?:ANTES|ANTERIORMENTE|YA) (?:INDICADO|SENALADO)(?=[.;]|$)",
               r"\1REFERENCIA ANTERIOR", s)
    s = re.sub(r"(?<=\d,00)\.- (?=MTS?\b)", " ", s)
    s = re.sub(r"(?<=\d) (?:MTS?|M)\b\.?", " METROS", s)
    s = re.sub(r"(?<=\d) HAS?\b\.?", " HECTAREAS", s)
    # Only the two explicit side lengths in words, never dates or coordinates.
    s = re.sub(r"\bMEDIRAN (DOS )?MIL METROS\b",
               lambda m: "MEDIRAN 2000 METROS" if m[1] else "MEDIRAN 1000 METROS", s)
    # Expand only complete, axis-qualified word lengths. Never turn e.g.
    # TRES MIL METROS into TRES 1000 METROS, or touch coordinate tokens.
    s = re.sub(r"(" + NS + r"|" + EW + r")((?: UTM)? (?:MIDEN|DE) )(DOS )?MIL METROS\b",
               lambda m: m[1] + m[2] + ("2000" if m[3] else "1000") + " METROS", s)
    # One metric unit shared by a matched pair of cardinal directions.
    paired = r"(" + NS + r" MEDIRAN [0-9.]{1,12})(?= Y DE " + EW + r" MEDIRAN [0-9.]{1,12} METROS\b)"
    s = re.sub(paired, r"\1 METROS", s)
    s = re.sub(r"\bDATUM (?:PROVISORIO (?:SUDAMERICANO )?|SUDAMERICANO )LA CANOA (?:DE )?1956\b",
               "DATUM PSAD56", s)
    s = re.sub(r"\bWGS[ -]?1984\b", "WGS84", s)
    # A stray semicolon between an axis and its grid, from the printed notice.
    s = re.sub(r"(?<=[A-Z]) ;(?=UTM\b)", " ", s)
    # The corners repeated "in the same datum and zone" name no other datum.
    # A zone number or hemisphere written after it stays, for the checks below to compare.
    s = re.sub(r"\bMISMOS? DATUM Y (?:MISMO )?HUSO\b(?!\s*[:,(°º]?\s*(?:N[°º.]?\s*)?(?:\d|NORTE\b|SUR\b|UTM\b))", "MISMA REFERENCIA", s)
    # The Mining Code's own words for a rectangle (art. 28), when no other shape is declared.
    if not re.search(r"\b(?:CUADRADO|RECTANGULO)\b", s):
        s = re.sub(r"\bPARALELOGRAMO DE ANGULOS RECTOS\b", "RECTANGULO", s)
    return re.sub(r"\b(PSAD|WGS)[ -](56|84)\b", r"\1\2", s)


def as_midpoint(s):
    """A manifestación whose ground is a rectangle centred on its point of interest, in a pedimento's words.

    Only the explicit legal wording counts: the diagonals crossing at that point. Any other
    manifestación (vertices, bearings, several pieces) keeps its text and stays for review.
    """
    s, ligado = re.subn(r"\bRECTANGULO (?:IMAGINARIO )?CUYAS DIAGONALES SE (?:CORTAN|CRUZAN|INTERSECTAN) EN EL "
                        r"PUNTO DE INTERES\b", "RECTANGULO CENTRADO", s)
    if ligado != 1 or s.count("PUNTO DE INTERES") != 1 or re.search(r"\bPUNTOS? MEDIOS?\b", s):
        return None
    if not re.search(r"\bMANIFESTACION\b", s) or re.search(r"\b(?:PEDIMENTO|SOLICITUD DE MENSURA)\b", s):
        return None
    # The size of each pertenencia is not the area of the ground.
    s = re.sub(r"\bPERTENENCIAS DE [0-9.,]+ HECTAREAS?(?: DE SUPERFICIE)? CADA UNA\b", "PERTENENCIAS", s)
    return re.sub(r"\bMANIFESTACION\b", "PEDIMENTO", s.replace("PUNTO DE INTERES", "PUNTO MEDIO"))


def verified(text: str, cve: str) -> str:
    """The normalized text of a document that names only the requested CVE."""
    normalized = unicodedata.normalize("NFD", text.upper())
    s = " ".join("".join(c for c in normalized if not unicodedata.combining(c)).split())
    codes = re.findall(r"\bCVE(?![A-Z])(?:[ :-]+([0-9]+)\b(?![.,-]\d))?", s)
    if not re.fullmatch(r"[0-9]{5,10}", cve) or set(codes) != {cve}:
        raise ValueError("CVE ausente, ambiguo o distinto del solicitado")
    return s


def review(text: str, cve: str, acto: str = "pedimento") -> dict:
    s = verified(text, cve)
    out = {"cve": cve, "status": "revisar", "ring_utm_m": None}
    s = normalize(s)
    if acto == "manifestacion":
        s = as_midpoint(s)
        if s is None:
            out["reason"] = "Terreno manifestado sin rectángulo en torno al punto de interés"
            return out
    issues = []
    if not re.search(r"\bPEDIMENTO\b", s):
        issues.append("acto_sin_pedimento")
    midpoints = s.count("PUNTO MEDIO")
    if midpoints != 1:
        issues.append("punto_medio_ausente" if midpoints == 0 else "punto_medio_multiple")
    if "UTM" not in s:
        issues.append("utm_ausente")
    for token, code in (
        ("MANIFESTACION", "mencion_manifestacion"),
        ("SOLICITUD DE MENSURA", "mencion_mensura"),
        ("PUNTO DE INTERES", "mencion_punto_interes"),
        ("PUNTOS MEDIOS", "mencion_puntos_medios"),
    ):
        if re.search(r"\b" + token + r"\b", s):
            issues.append(code)
    if issues:
        out["reason"] = "Tipo de acto o punto medio ambiguo"
        out["diagnostico"] = issues
        return out

    s, shared_unit = EAST_WITHOUT_UNIT.subn(r"\g<0> METROS", s)
    if shared_unit and len(re.findall(r"\bESTE(?: *[:=] *| )(?=[0-9+-])", s)) != 1:
        out["reason"] = "Verificar coordenada este"
        return out
    n, e = coordinate(s, "NORTE"), coordinate(s, "ESTE")
    if n is None or e is None:
        # Missing coordinates and an incomplete CRS are independent problems.
        # Report the first failed check, never claim the measurements passed.
        out["reason"] = ("Verificar ambas coordenadas del punto medio" if n is None and e is None
                         else "Verificar coordenada norte" if n is None else "Verificar coordenada este")
        return out
    # Match candidateSchema in src/lib/cadastre/bulletinLayer.ts before batching.
    if not (3_000_000 <= n <= 8_100_000 and 90_000 <= e <= 910_000):
        out["reason"] = "Coordenadas fuera del rango de publicación"
        return out
    out.update(north_m=n, east_m=e)
    if shared_unit:
        out["east_unit_unconfirmed"] = True
    h, w = side(s, NS), side(s, EW)
    shapes = set(re.findall(r"\b(?:CUADRADO|RECTANGULO)\b", s))
    square = "CUADRADO" in shapes
    ha = area(s, square)
    if not (len(shapes) == 1 and h and w and ha and (not square or h == w) and h * w == ha * 10000):
        issues = []
        if len(shapes) != 1:
            issues.append("forma_ausente" if not shapes else "forma_multiple")
        if not h:
            issues.append(side_issue(s, NS, "lado_ns"))
        if not w:
            issues.append(side_issue(s, EW, "lado_eo"))
        if not ha:
            mentions = list(re.finditer(NUMBER + r" HECTAREAS\b", s))
            issues.append("superficie_no_reconocida" if not mentions else "superficie_invalida_o_ambigua")
        if square and h and w and h != w:
            issues.append("cuadrado_lados_distintos")
        if h and w and ha and h * w != ha * 10000:
            issues.append("superficie_no_coincide")
        out["reason"] = "Verificar forma, lados y superficie declarada"
        out["diagnostico"] = issues
        return out
    if h > 50_000 or w > 50_000 or ha > 5_000:
        out["reason"] = "Dimensiones o superficie fuera del rango de publicación"
        return out
    out.update(area_ha=ha, width_m=w, height_m=h)
    # A separate, read-only check may compare these numbers with the cadastre.
    # A partial, unsupported or contradictory reference is not an omission.
    if not re.search(r"\b(?:DATUM|HUSO|ZONA|HEMISFERIO|EPSG|CANOA|SIRGAS|PSAD|WGS|SAD|NAD|"
                     r"ITRF|CHUA|P\. *S\. *A\. *D|W\. *G\. *S|UTM[ (:°=-]*1[89]\b|1[89] *°? *(?:S|SUR|N|NORTE)\b)", s):
        out["missing_crs"] = True
    if shared_unit:
        if re.search(r"\b(?:DATUM|PSAD56|WGS84|HUSO|ZONA|SIRGAS|SAD69)\b", s):
            out["reason"] = "Verificar unidad de la coordenada este"
        else:
            out["reason"] = "Unidad este sin confirmar y sin datum ni huso reconocibles"
        return out
    if re.search(r"\bDATUM\b(?! *[:=]? *(?:PSAD56|WGS84)\b)|\b(?:NAD[ -]?\d+|SAD[ -]?69|SIRGAS)\b", s):
        out["reason"] = "Datum no reconocido o incompatible"
        return out
    refs = re.findall(r"\b(?:HUSO|ZONA) *[:=]? *(\d+)([A-Z]*)\b", s)
    zones = {z for z, _ in refs}
    datums = set(re.findall(r"\b(?:PSAD56|WGS84)\b", s))
    if len(datums) > 1 or len(zones) > 1:
        out["reason"] = "Referencias UTM contradictorias"
        return out
    if not datums or not zones:
        if not datums and not zones:
            out["reason"] = "Sin datum ni huso reconocibles"
        else:
            out["reason"] = "Sin datum reconocible" if not datums else "Sin huso reconocible"
        return out
    if (not zones <= {"18", "19"}
            or any(suffix not in ("", "S", "SUR", "H") for _, suffix in refs)
            or re.search(r"\b(?:HUSO|ZONA) *[:=]? *\d+[A-Z]*(?:[.,]\d| *(?:/|Y|O|-|,) *\d)", s)):
        out["reason"] = "Huso UTM no admitido o ambiguo"
        return out
    north = r"\b(?:(?:HUSO|ZONA) *[:=]? *\d+[A-Z]*|HEMISFERIO)[ (,°:-]*(?:NORTE|N)\b(?! *[:=] *\d)"
    if re.search(north, s):
        out["reason"] = "Hemisferio norte incompatible con el catastro chileno"
        return out
    # H is the 40°S–32°S latitude band. Stay strictly inside it even at the
    # extremes of the admitted eastings; leave borderline values for review.
    if any(suffix == "H" for _, suffix in refs) and not (datums == {"WGS84"} and 5_580_000 <= n <= 6_440_000):
        out["reason"] = "Banda UTM incompatible con el punto"
        return out
    out.update(datum=datums.pop(), zone=int(zones.pop()), status="candidato_para_revision")
    out["ring_utm_m"] = [[e + dx*w/2, n + dy*h/2] for dx, dy in
                         [(-1,-1), (1,-1), (1,1), (-1,1), (-1,-1)]]
    return out


def main():
    from pypdf import PdfReader
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("cve")
    args = parser.parse_args()
    pdf = PdfReader(args.pdf)
    text = "\n".join(page.extract_text() or "" for page in pdf.pages)
    print(json.dumps(review(text, args.cve), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()


