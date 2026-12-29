"""Genera un explorador local del corte SQLite. No consulta servicios externos."""

import argparse
import json
import re
import sqlite3
from collections import Counter
from contextlib import closing
from datetime import date
from html import escape
from pathlib import Path
from string import Template

TIPOS = {"pedimento": "Pedimento", "manifestacion": "Manifestación", "mensura": "Solicitud de mensura"}
ESTADOS = {
    "sin_lectura": "Sin lectura registrada",
    "sin_ubicar": "Sin ubicar",
    "sin_datum": "Datum pendiente",
    "conflicto": "En conflicto",
    "referencial": "Referencial",
}


def fmt(n):
    return f"{n:,}".replace(",", ".")


def fecha(iso):
    return date.fromisoformat(iso).strftime("%d/%m/%Y")


def generar(base, salida):
    if salida.suffix.lower() != ".html" or salida.is_symlink() or salida.resolve() == base.resolve():
        raise ValueError("La salida debe ser un HTML independiente")
    with closing(sqlite3.connect(base.resolve(strict=True).as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        rev, corte, ultimo, fuente = db.execute(
            "SELECT revision,corte,fecha_indice,fuente FROM origen"
        ).fetchone()
        anuales = db.execute(
            """
            SELECT substr(mes,1,4),sum(inventariadas),sum(cotejadas),sum(faltantes),
                   sum(adicionales),sum(avisos) FROM cobertura GROUP BY 1 ORDER BY 1 DESC
        """
        ).fetchall()
        registros = []
        referencias = Counter()
        estados = Counter()
        for f, num, cve, tipo, nombre, region, provincia, estado, pdf in db.execute(
            """
            SELECT fecha,numero,cve,tipo,nombre,region,provincia,estado,pdf
            FROM avisos ORDER BY fecha DESC,cve DESC
        """
        ):
            ruta = "https://www.diariooficial.interior.gob.cl/publicaciones/" + f.replace("-", "/")
            if not (
                re.fullmatch(r"[0-9]{5,6}", num)
                and re.fullmatch(r"[0-9]{5,10}", cve)
                and pdf == f"{ruta}/{num}/07/{cve}.pdf"
                and tipo in TIPOS
                and estado in ESTADOS
            ):
                raise ValueError("Identidad, enlace o clasificación no reconocidos")
            fecha(f)
            estados[estado] += 1
            referencias[f[:4]] += int(estado == "referencial")
            registros.append([f, num, cve, tipo, nombre, region, provincia, estado])
        extras = db.execute(
            "SELECT numero,fecha FROM ediciones WHERE NOT inventario ORDER BY fecha"
        ).fetchall()
    inv, cotejadas, faltan, adicionales, n = [sum(r[i] for r in anuales) for i in range(1, 6)]
    if not inv or not n or n != len(registros) or len(extras) != adicionales or inv != cotejadas + faltan:
        raise ValueError("Inventario o conteo de avisos inconsistente")
    filas = []
    for ano, total, ok, pendientes, extra, avisos in anuales:
        barra = (
            f'<progress value="{ok}" max="{total}" aria-label="Ediciones recuperadas de {escape(ano)}"></progress>'
            if total
            else ""
        )
        filas.append(
            f'<tr><th scope="row">{escape(ano)}</th><td>{barra} {fmt(ok)} / {fmt(total)}</td>'
            f"<td>{fmt(pendientes)}</td><td>{fmt(extra)}</td><td>{fmt(avisos)}</td>"
            f"<td>{fmt(referencias[ano])}</td></tr>"
        )
    detalle = ", ".join(f"{escape(num)} del {fecha(f)}" for num, f in extras)
    datos = json.dumps([TIPOS, ESTADOS, registros], ensure_ascii=False, separators=(",", ":"))
    datos = datos.replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")
    html = PLANTILLA.substitute(
        rev=escape(rev[:12]),
        fuente=escape(fuente),
        corte=fecha(corte),
        ultimo=fecha(ultimo),
        total=fmt(n),
        inv=fmt(inv),
        ok=fmt(cotejadas),
        faltantes=fmt(faltan),
        extra=fmt(adicionales),
        porcentaje=f"{100*cotejadas/inv:.1f}".replace(".", ","),
        copias=fmt(cotejadas + adicionales),
        refs=fmt(sum(referencias.values())),
        revisar=fmt(n - sum(referencias.values())),
        desglose=" · ".join(
            f"{fmt(estados[k])} {v.lower()}" for k, v in ESTADOS.items() if k != "referencial"
        ),
        nota=("Fuera del inventario se conservan las ediciones " + detalle + ".") if extras else "",
        filas="".join(filas),
        datos=datos,
    )
    salida.write_text(html, encoding="utf-8")


PLANTILLA = Template(
    r"""<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="x-dns-prefetch-control" content="off">
<title>Veta Catastro · Archivo del Boletín</title>
<style>
:root{--ink:#14353a;--teal:#006558;--muted:#526869;--line:#d9e3df;--amber:#743d08;--sand:#fff1d4}
*{box-sizing:border-box}body{margin:0;background:#f4f6f2;color:var(--ink);font:15px/1.5 system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums}
main,header div,footer{width:min(1180px,93%);margin:auto}header{background:#0a3637;color:white}
.row,header div,nav{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header div{padding:16px 0}header strong{display:flex;gap:9px;align-items:center;letter-spacing:.055em;font-size:18px}header span{font-size:13px;color:#c9e9df}
h1,h2,p{margin:0}h1{font-size:clamp(28px,4vw,40px);letter-spacing:-.045em;line-height:1.14;margin:5px 0 9px}
h2{font-size:22px;letter-spacing:-.025em}.over{color:var(--teal);font-weight:740;font-size:12px;letter-spacing:.09em;text-transform:uppercase}
main{padding-top:26px}main>*+*{margin-top:16px}small,.muted,footer{font-size:13px;color:var(--muted)}
.alert{padding:14px 18px;background:var(--sand);color:var(--amber);border-radius:12px;border:1px solid #ebd0a0}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
article,details,section{background:white;border:1px solid var(--line);border-radius:15px;padding:18px}
article{font-size:14px;font-weight:630}article b{display:block;font-size:clamp(25px,3.2vw,34px);letter-spacing:-.03em;line-height:1.35}
article small{font-weight:450}article:first-child{background:#0b4440;color:white}article:first-child small{color:#cfebe2}
summary{font-weight:720;cursor:pointer}details p{margin-top:12px}details[open] summary{margin-bottom:10px}
button,select,input{font:inherit;color:var(--ink);background:white;border-radius:9px;border:1px solid #b2c7c2;padding:9px 10px;min-height:44px;max-width:100%}
button,select{cursor:pointer}button{font-weight:650;color:var(--teal)}button:disabled{opacity:.48;cursor:default}
button:enabled:hover{background:#eaf4ef}:focus-visible{outline:3px solid #207bb5;outline-offset:2px}
.filters{display:grid;grid-template-columns:1.65fr .7fr 1.18fr 1.1fr 1.1fr;gap:11px;margin:15px 0}
label{font-size:13px;font-weight:620;min-width:0}input,select{display:block;width:100%;margin-top:4px;font-size:15px;font-weight:450}
.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px;text-align:left}
th,td{padding:11px 10px;border-bottom:1px solid var(--line);vertical-align:middle}thead{background:#f0f5f2;color:#425d5c;font-size:13px}
tbody tr:hover{background:#f8faf7}td small{display:block;margin-top:2px}td.name{font-weight:670;max-width:300px;overflow-wrap:anywhere}
.years{text-align:right;min-width:680px}.years th,.years td{padding:7px 10px}.years th:first-child{text-align:left}
progress{height:10px;accent-color:var(--teal);width:90px;vertical-align:middle;margin-right:8px}
.pill{background:#edf1f2;color:#40565b;font-weight:640;padding:4px 8px;border-radius:6px;white-space:nowrap;font-size:13px}
.sin_datum,.sin_ubicar,.conflicto{background:var(--sand);color:var(--amber)}.referencial{background:#e4edf9;color:#245080}
nav{padding:12px 0}nav button{font-size:14px}nav div{display:flex;align-items:center;gap:8px}nav.bottom{padding-bottom:0}
a{color:var(--teal);text-underline-offset:3px;font-weight:680;white-space:nowrap}footer{padding:20px 0 35px}footer p+p{margin-top:8px}
#empty{padding:18px;margin-top:10px;background:var(--sand);color:var(--amber);border-radius:10px}
@media(max-width:940px){.cards{grid-template-columns:1fr 1fr}.filters{grid-template-columns:1fr 1fr}.filters label:first-child{grid-column:1/-1}}
@media(max-width:740px){
article,section,details{padding:13px}.cards{gap:8px}header div{gap:5px}header span{font-size:12px}
#results,#results tbody,#results tr{display:block;width:100%}#results thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
#results tr{padding:12px 0;border-top:1px solid var(--line)}#results td{display:block;border:0;padding:3px;max-width:none}
#results td small{display:inline;margin-left:9px}#results td.name{font-size:17px}#results td:last-child{padding-top:10px}
#results td:last-child a{display:inline-block;padding:6px 0}nav div{width:100%;justify-content:space-between}
nav button{padding:7px;font-size:13px}.filters{gap:9px}input,select{font-size:16px;padding:8px 5px}
}
</style>
</head>
<body>
<header><div><strong><svg width="31" height="29" viewBox="0 0 40 36" aria-hidden="true"><path fill="#efffef" d="M0 3h9l6 9h8l-5 7h-7z"/><path fill="#ff9855" d="M30 3h10L29 19H19z"/><path fill="#65dec1" d="M12 21h16l-8 13z"/></svg>VETA CATASTRO</strong><span>Copia local · Última edición $ultimo</span></div></header>
<main>
<div><div class="over">Chile · Boletín Oficial de Minería</div><h1>Archivo de avisos mineros</h1>
<p>Pedimentos, manifestaciones y solicitudes de mensura. Consulta por publicación, territorio y estado de lectura.</p></div>
<div class="alert"><strong>Cobertura parcial.</strong> Faltan $faltantes ediciones del inventario y puede haber solicitudes sin publicar. Un resultado vacío no acredita que un terreno esté libre. Verifica el expediente y el catastro vigente.</div>
<div class="cards">
<article>Avisos archivados<b>$total</b><small>En $copias ediciones recuperadas</small></article>
<article>Ediciones del inventario<b>$porcentaje %</b><small>$ok de $inv al $corte</small></article>
<article>Con referencia espacial<b>$refs</b><small>Ubicaciones aproximadas</small></article>
<article>Sin referencia espacial<b>$revisar</b><small>Pendientes de revisión</small></article>
</div>
<details><summary>Cobertura por año · $ok ediciones del inventario y $extra adicionales</summary>
<p class="muted">El inventario observado comienza el 03/07/2017. Entre el 01/01/2017 y el 02/07/2017 faltan los archivos de los editores anteriores. Los días sin enlace tampoco se dan por vacíos.</p>
<div class="scroll" tabindex="0" role="region" aria-label="Cobertura por año">
<table class="years" aria-label="Ediciones y avisos por año"><thead><tr><th scope="col">Año</th><th scope="col">Recuperadas / inventario</th><th scope="col">Faltan</th><th scope="col">Adicionales</th><th scope="col">Avisos</th><th scope="col">Con referencia</th></tr></thead><tbody>$filas</tbody></table></div>
<p class="muted">$nota El porcentaje mide ediciones recuperadas. Una edición archivada puede contener avisos sin lectura o sin ubicación. Las referencias espaciales son interpretaciones de Veta y no acreditan vigencia.</p>
<p class="muted"><b>Pendientes de revisión</b> · $desglose</p></details>
<section aria-labelledby="buscador">
<div class="row"><h2 id="buscador">Consultar avisos</h2><button id="reset" type="button">Limpiar filtros</button></div>
<div class="filters">
<label>Nombre o CVE<input type="search" id="buscar" placeholder="Buscar aviso" maxlength="300" autocomplete="off"></label>
<label>Año<select id="ano"><option value="">Todos</option></select></label>
<label>Tipo<select id="tipo"><option value="">Todos</option></select></label>
<label>Estado<select id="estado"><option value="">Todos</option><option value="pendientes">Todos los pendientes</option></select></label>
<label>Provincia<select id="provincia"><option value="">Todas</option></select></label></div>
<p class="muted">Al elegir una provincia se incluyen también los avisos sin provincia confirmada. La búsqueda usa esta copia. Abrir un PDF del Diario Oficial requiere conexión.</p>
<nav aria-label="Paginación superior"><span aria-live="polite" id="count"></span><div><button class="prev">Anterior</button><small class="page"></small><button class="next">Siguiente</button></div></nav>
<noscript>Abre este archivo en un navegador con JavaScript para buscar los avisos.</noscript>
<div class="scroll"><table id="results" aria-label="Avisos archivados por fecha de publicación"><thead><tr>
<th scope="col">Fecha y edición</th><th scope="col">Nombre y CVE</th><th scope="col">Tipo</th><th scope="col">Provincia y región</th><th scope="col">Estado</th><th scope="col">Original</th>
</tr></thead><tbody id="rows"></tbody></table></div>
<p id="empty" hidden>Ningún aviso coincide en esta copia parcial. Comprueba la cobertura del año y los avisos sin provincia.</p>
<nav class="bottom" aria-label="Paginación inferior"><span>Fuente · Diario Oficial de Chile</span><div><button class="prev">Anterior</button><small class="page"></small><button class="next">Siguiente</button></div></nav>
</section>
</main>
<footer><p>$fuente · Inventario al $corte · Última edición archivada $ultimo · Revisión local $rev</p>
<p>Los nombres, fechas y códigos se muestran según el índice archivado. Comprueba cada documento con su código de verificación electrónica (CVE). El archivo no contiene los PDF originales.</p></footer>
<script type="application/json" id="datos">$datos</script>
<script>
'use strict';
const el=id=>document.getElementById(id), [tipos,estados,avisos]=JSON.parse(el('datos').textContent);
const fmt=n=>n.toLocaleString('es-CL'), normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const nombres=avisos.map(a=>normal(a[4]+' '+a[2]));
const missing='Por determinar', size=25;
const option=(id,key,val)=>el(id).add(new Option(val,key));
Object.entries(tipos).forEach(([k,v])=>option('tipo',k,v));
Object.entries(estados).forEach(([k,v])=>option('estado',k,v));
document.querySelectorAll('.years tbody th').forEach(h=>option('ano',h.textContent,h.textContent));
[...new Set(avisos.map(a=>a[6]||missing))].sort((a,b)=>a.localeCompare(b,'es')).forEach(s=>option('provincia',s,s));
let visibles=[],pagina=0;
function filtrar(){
  const q=normal(el('buscar').value),ano=el('ano').value,tipo=el('tipo').value,estado=el('estado').value,prov=el('provincia').value;
  visibles=avisos.filter((a,i)=>(!ano||a[0].startsWith(ano))&&(!tipo||a[3]===tipo)&&
    (!prov||!a[6]||a[6]===prov)&&(!estado||(estado==='pendientes'?a[7]!=='referencial':a[7]===estado))&&
    (!q||nombres[i].includes(q)||('cve '+a[2]).includes(q)));
  pagina=0;
  dibujar();
}
function nodo(tag,valor,clase){
  const n=document.createElement(tag);n.textContent=valor;if(clase)n.className=clase;return n;
}
function dibujar(){
  const inicio=pagina*size,fin=Math.min(inicio+size,visibles.length),paginas=Math.ceil(visibles.length/size);
  el('count').textContent=visibles.length?fmt(inicio+1)+'–'+fmt(fin)+' de '+fmt(visibles.length)+' avisos':'0 avisos';
  el('empty').hidden=!!visibles.length;
  document.querySelectorAll('.page').forEach(s=>s.textContent=paginas?fmt(pagina+1)+' / '+fmt(paginas):'—');
  document.querySelectorAll('.prev').forEach(s=>s.disabled=pagina===0);
  document.querySelectorAll('.next').forEach(s=>s.disabled=pagina+1>=paginas);
  const fragment=document.createDocumentFragment();
  for(const [fecha,num,cve,tipo,nombre,region,prov,estado] of visibles.slice(inicio,fin)){
    const tr=nodo('tr',''),td=(v,css)=>{const c=nodo('td',v,css);tr.append(c);return c};
    td(fecha.split('-').reverse().join('/')).append(nodo('small','Ed. '+num));
    td(nombre,'name').append(nodo('small','CVE '+cve));
    td(tipos[tipo]);
    td(prov||missing).append(nodo('small',region||'Región por determinar'));
    td('').append(nodo('span',estados[estado],'pill '+estado));
    const link=nodo('a','Ver PDF');link.target='_blank';link.rel='noreferrer noopener';
    link.setAttribute('aria-label','Abrir PDF del Diario Oficial, CVE '+cve);
    link.href='https://www.diariooficial.interior.gob.cl/publicaciones/'+fecha.replaceAll('-','/')+'/'+num+'/07/'+cve+'.pdf';
    td('').append(link);fragment.append(tr);
  }
  el('rows').replaceChildren(fragment);
}
document.querySelectorAll('select').forEach(s=>s.onchange=filtrar);
el('buscar').oninput=filtrar;
el('reset').onclick=()=>{document.querySelectorAll('select,input').forEach(s=>s.value='');filtrar();el('buscar').focus()};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{
  pagina+=b.classList.contains('next')?1:-1;dibujar();
  if(b.closest('.bottom'))el('buscador').scrollIntoView({block:'start'});
});
filtrar();
</script>
</body></html>"""
)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=Path)
    parser.add_argument("salida", type=Path)
    args = parser.parse_args()
    generar(args.base, args.salida)
