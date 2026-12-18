"""Revisión local de pedimentos. Coordenadas de cuadrícula, nunca GeoJSON geográfico."""
import argparse
import json
import re
import unicodedata
from pathlib import Path


def review(text: str, cve: str) -> dict:
    normalized = unicodedata.normalize("NFD", text.upper())
    s = " ".join("".join(c for c in normalized if not unicodedata.combining(c)).split())
    if not re.fullmatch(r"\d{5,10}", cve) or set(re.findall(r"\bCVE[\s:-]+(\d+)\b", s)) != {cve}:
        raise ValueError("CVE ausente, ambiguo o distinto del solicitado")
    out = {"cve": cve, "status": "revisar", "ring_utm_m": None}
    if "PEDIMENTO" not in s or s.count("PUNTO MEDIO") != 1:
        return out
    num = r"(\d{1,3}(?:\.\d{3})+|\d+)"
    def value(pattern):
        matches = re.findall(pattern, s)
        return int(matches[0].replace(".", "")) if len(matches) == 1 else None

    # Accept integer metres and Chilean thousands separators only.
    n = value(r"\bNORTE\s*[:=]\s*" + num + r"\s*METROS\b")
    e = value(r"\bESTE\s*[:=]\s*" + num + r"\s*METROS\b")
    if not (n and e and 1_000_000 <= n <= 9_999_999 and 100_000 <= e <= 900_000
            and re.search(r"\bU\.?\s*T\.?\s*M\b", s)):
        return out
    out.update(north_m=n, east_m=e)
    h = value(r"NORTE A SUR (?:MEDIRAN|DE) " + num + r" METROS\b")
    w = value(r"ESTE A OESTE (?:MEDIRAN|DE) " + num + r" METROS\b")
    ha = value(r"(?<![\d.,])" + num + r" HECTAREAS\b")
    if not (h and w and ha and "RECTANGULO" in s and h * w == ha * 10000):
        return out
    out.update(area_ha=ha, width_m=w, height_m=h)
    zones = set(re.findall(r"\b(?:HUSO|ZONA)\s*[:=]?\s*(\d{1,2})(?=S?\b)", s))
    datums = {d.replace(" ", "") for d in re.findall(r"\b(?:PSAD ?56|WGS ?84|SAD ?69|SIRGAS)\b", s)}
    if len(zones) != 1 or not zones <= {"18", "19"} or len(datums) != 1 or not datums <= {"PSAD56", "WGS84"}:
        out["reason"] = "Confirmar datum y huso en el original"
        return out
    if re.search(r"(?:HUSO|ZONA)\s*[:=]?\s*\d+\s*(?:NORTE|N)\b", s):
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
