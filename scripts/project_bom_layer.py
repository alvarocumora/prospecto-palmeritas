"""Build a public, geometry-only batch from the official index. No DB credentials."""
import io
import json
import re
import sys
from pathlib import Path
from urllib.request import HTTPRedirectHandler, build_opener
from review_bom_pdf import review

PDF = re.compile(
    r"https://www\.diariooficial\.interior\.gob\.cl/publicaciones/"
    r"(\d{4}/\d\d/\d\d)/(\d{5,6})/07/(\d{5,10})\.pdf"
)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def project(url, read, *, rechazos=None, diagnosticos=None, acto="pedimento"):
    match = PDF.fullmatch(url)
    if not match:
        raise ValueError("URL no oficial")
    date, edition, cve = match.groups()
    row = review(read(url), cve, acto)
    if not row["ring_utm_m"] or row["area_ha"] > 5000:
        if rechazos is not None:
            rechazos[row.get("reason", "Verificar geometría")] += 1
        if diagnosticos is not None:
            diagnosticos.update(row.get("diagnostico", ()))
        return None
    fields = ("datum", "zone", "east_m", "north_m", "area_ha", "width_m", "height_m")
    return dict(cve=cve, published=date.replace("/", "-"), edition=edition,
                **{k: row[k] for k in fields})


def read_pdf(url):
    from pypdf import PdfReader
    with build_opener(NoRedirect()).open(url, timeout=12) as response:
        data = response.read(8_000_001)
    if len(data) > 8_000_000 or not data.startswith(b"%PDF-"):
        raise ValueError("PDF inválido")
    pdf = PdfReader(io.BytesIO(data))
    if len(pdf.pages) > 12:
        raise ValueError("Revisar documento extenso")
    return "\n".join(page.extract_text() or "" for page in pdf.pages)


if __name__ == "__main__":
    urls = json.loads(Path(sys.argv[1]).read_text())["pdfs"]
    batch = []
    errors = 0
    for url in dict.fromkeys(urls):
        try:
            candidate = project(url, read_pdf)
            if candidate:
                batch.append(candidate)
        except Exception as exc:
            errors += 1
            print("Pendiente de revisión:", type(exc).__name__, file=sys.stderr)
    print(f"PDF: {len(urls)}, candidatos: {len(batch)}, errores: {errors}")
    Path(sys.argv[2]).write_text(json.dumps(batch))
    if urls and errors == len(urls):
        raise SystemExit("No se pudo procesar ningún PDF")

