"""Revisión local de pedimentos. Coordenadas de cuadrícula, nunca GeoJSON geográfico."""
import argparse
import json
import re
import unicodedata
from pathlib import Path


def review(text: str, cve: str) -> dict:
    normalized = unicodedata.normalize("NFD", text.upper())
    s = " ".join("".join(c for c in normalized if not unicodedata.combining(c)).split())
    codes = re.findall(r"\bCVE(?![A-Z])(?:[ :-]+([0-9]+)\b(?![.,-]\d))?", s)
    if not re.fullmatch(r"[0-9]{5,10}", cve) or set(codes) != {cve}:
        raise ValueError("CVE ausente, ambiguo o distinto del solicitado")
    out = {"cve": cve, "status": "revisar", "ring_utm_m": None}
    # Keep references to the same midpoint, but never merge two real coordinate pairs.
    s = re.sub(r"\bU\.?\s*T\.?\s*M\.?(?![A-Z])", "UTM", s)
    s = re.sub(r"\bPUNTO MEDIO YA INDICADO\b", "REFERENCIA ANTERIOR", s)
    if (not re.search(r"\bPEDIMENTO\b", s) or s.count("PUNTO MEDIO") != 1 or "UTM" not in s
            or re.search(r"\b(?:MANIFESTACION|SOLICITUD DE MENSURA|PUNTO DE INTERES|PUNTOS MEDIOS)\b", s)):
        return out

    # Thousands use dots. Accept a decimal comma only when the fraction is zero.
    num = r"(?<![\w.,+-])(\d{1,3}(?:\.\d{3}){1,2}|\d{1,8})(?:,(\d{1,6}))?"
    def value(*patterns):
        matches = [pair for pattern in patterns for pair in re.findall(pattern, s)]
        if len(matches) != 1:
            return None
        whole, fraction = matches[0]
        if fraction.strip("0"):
            return None
        return int(whole.replace(".", ""))

    def coordinate(axis):
        return value(
            rf"\b{axis}\s*[:=]\s*" + num + r"\s*METROS\b",
            num + rf"\s*METROS\s+{axis}\b(?!\s*[:=–—-]|\s+A\s+(?:SUR|OESTE)\b)",
        )

    n, e = coordinate("NORTE"), coordinate("ESTE")
    if n is None or e is None:
        out["reason"] = "Coordenadas ausentes, ambiguas o con fracciones de metro"
        return out
    # Match candidateSchema in src/lib/cadastre/bulletinLayer.ts before batching.
    if not (3_000_000 <= n <= 8_100_000 and 90_000 <= e <= 910_000):
        out["reason"] = "Coordenadas fuera del rango de publicación"
        return out
    out.update(north_m=n, east_m=e)
    length = r"(?: UTM)? (?:MEDIRAN|MIDEN|DE) " + num + r" METROS\b"
    before = num + r" METROS EN EL SENTIDO "
    ns = r"\bNORTE(?: A | *[-–—] *)SUR\b"
    ew = r"\bESTE(?: A | *[-–—] *)OESTE\b"
    h = value(ns + length, before + ns)
    w = value(ew + length, before + ew)
    ha = value(num + r" HECTAREAS\b")
    if not (h and w and ha and "RECTANGULO" in s and h * w == ha * 10000):
        out["reason"] = "Verificar forma, lados y superficie declarada"
        return out
    if h > 50_000 or w > 50_000 or ha > 5_000:
        out["reason"] = "Dimensiones o superficie fuera del rango de publicación"
        return out
    out.update(area_ha=ha, width_m=w, height_m=h)
    s = re.sub(r"\bDATUM (?:PROVISORIO )?SUDAMERICANO LA CANOA (?:DE )?1956\b", "DATUM PSAD56", s)
    s = re.sub(r"\b(PSAD|WGS)[ -](56|84)\b", r"\1\2", s)
    if re.search(r"\bDATUM\b(?! *[:=]? *(?:PSAD56|WGS84)\b)|\b(?:NAD[ -]?\d+|SAD[ -]?69|SIRGAS)\b", s):
        return out
    zones = set(re.findall(r"\b(?:HUSO|ZONA)\s*[:=]?\s*(\d{1,2})(?=[SN]?\b)", s))
    datums = {d.replace(" ", "") for d in re.findall(r"\b(?:PSAD ?56|WGS ?84|SAD ?69|SIRGAS)\b", s)}
    if len(zones) != 1 or not zones <= {"18", "19"} or len(datums) != 1 or not datums <= {"PSAD56", "WGS84"}:
        out["reason"] = "Confirmar datum y huso en el original"
        return out
    if re.search(r"\b(?:(?:HUSO|ZONA) *[:=]? *\d+|HEMISFERIO)[ ,°:-]*(?:NORTE|N)\b", s):
        out["reason"] = "Hemisferio norte incompatible con el catastro chileno"
        return out
    if re.search(r"\b(?:HUSO|ZONA) *[:=]? *\d+(?:[.,/]\d|[A-RT-Z])", s):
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
