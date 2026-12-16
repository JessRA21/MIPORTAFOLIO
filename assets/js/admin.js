(() => {
    'use strict';

    const JSON_PATH = ['assets', 'data', 'certificados.json'];
    const PDF_ROOT = ['assets', 'PDF'];
    const ICONOS = [
        ['mortarboard-fill', 'Birrete'], ['award-fill', 'Premio'], ['code-slash', 'Código'],
        ['cpu-fill', 'Procesador'], ['cloud-check-fill', 'Nube'], ['router-fill', 'Redes'],
        ['shield-lock-fill', 'Ciberseguridad'], ['database-fill', 'Base de datos'],
        ['terminal-fill', 'Terminal'], ['bug-fill', 'Pruebas / QA'], ['kanban-fill', 'Gestión'],
        ['globe2', 'Web'], ['bar-chart-fill', 'Datos'], ['patch-check-fill', 'Verificado'],
        ['calculator-fill', 'Pensamiento Lógico Matemático'], ['robot', 'Inteligencia Artificial']
    ];
    const collator = new Intl.Collator('es', { sensitivity: 'base' });

    const $ = (id) => document.getElementById(id);
    const el = {
        connect: $('btn-connect'), publish: $('btn-publish'), status: $('status'), statusText: $('status-text'),
        msg: $('msg'), form: $('cert-form'), formTitle: $('form-title'), inst: $('f-inst'), instNewBox: $('new-inst-box'),
        instNew: $('f-inst-new'), tipo: $('f-tipo'), fecha: $('f-fecha'), es: $('f-es'), icon: $('f-icon'),
        pdf: $('f-pdf'), badge: $('f-badge'), pdfHint: $('pdf-hint'), badgeHint: $('badge-hint'),
        save: $('btn-save'), saveText: $('save-text'), cancel: $('btn-cancel'), list: $('list')
    };
    
    let root = null; 
    let data = { certificados: [] };
    let locales = [];
    let editingId = null;
    let listaAbierta = false;
    const GRUPOS_VISIBLES = 3;
    const NEW = '__nueva__';
    const TIPOS = { certificado: 'Certificado', constancia: 'Constancia', asistencia: 'Constancia de asistencia', reconocimiento: 'Reconocimiento', participacion: 'Reconocimiento de participación' };

    /* Tema (comparte la preferencia del portafolio) */

    (() => {
        const icon = $('theme-icon');
        let t = 'dark';
        try { t = localStorage.getItem('portfolio-theme') || 'dark'; } catch (e) {}
        const apply = (v) => {
            document.documentElement.setAttribute('data-theme', v);
            icon.className = v === 'light' ? 'bi bi-sun-fill btn-icon' : 'bi bi-moon-stars-fill btn-icon';
        };
        apply(t);
        $('theme-toggle').addEventListener('click', () => {
            t = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
            try { localStorage.setItem('portfolio-theme', t); } catch (e) {}
            apply(t);
        });
    })();

    try { localStorage.setItem('portfolio-admin', '1'); } catch (e) {}

    /* Utilidades */

    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const limpiarNombre = (s) => String(s).replace(/[\\/:*?"<>|#%]/g, '').replace(/\s+/g, ' ').trim();
    const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const extDe = (f) => { const m = /\.([a-z0-9]+)$/i.exec(f.name); return m ? m[1].toLowerCase() : 'pdf'; };
    const fechaBonita = (iso) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return 'Sin fecha';
        const [y, m, d] = iso.split('-');
        const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        return `${d} ${meses[+m - 1]} ${y}`;
    };
    let msgTimer = null;
    function mensaje(txt, tipo, ms) {
        clearTimeout(msgTimer);
        if (txt && ms) msgTimer = setTimeout(() => mensaje(''), ms);
        el.msg.hidden = !txt;
        el.msg.textContent = txt || '';
        el.msg.className = 'admin-msg' + (tipo ? ' ' + tipo : '');
    }
    function setStatus(ok, txt) {
        el.status.classList.toggle('ok', ok);
        el.statusText.textContent = txt;
    }
    const ordenarLista = (arr) => arr.sort((a, b) =>
        collator.compare(a.institucion, b.institucion) || collator.compare(a.titulo.es, b.titulo.es));
    const ordenar = () => ordenarLista(data.certificados);
    const todos = () => [...data.certificados, ...locales.map((c) => ({ ...c, local: true }))];
    const visibles = () => ordenarLista(root ? todos() : locales.map((c) => ({ ...c, local: true })));
    const instituciones = () => [...new Set(todos().map((c) => c.institucion))].sort(collator.compare);
    const sinBlobs = (c) => { const { archivoBlob, insigniaBlob, local, ...r } = c; return r; };

    /* Base de datos del navegador (la comparte el portafolio) */

    const DB = 'portafolio-certs', ST = 'certs';
    const abrirDb = () => new Promise((res, rej) => {
        const q = indexedDB.open(DB, 1);
        q.onupgradeneeded = () => q.result.createObjectStore(ST, { keyPath: 'id' });
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
    });
    async function dbTodos() {
        const db = await abrirDb();
        return new Promise((res, rej) => { const r = db.transaction(ST).objectStore(ST).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); });
    }
    async function dbGuardar(rec) {
        const db = await abrirDb();
        return new Promise((res, rej) => { const t = db.transaction(ST, 'readwrite'); t.objectStore(ST).put(rec); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    }
    async function dbBorrar(id) {
        const db = await abrirDb();
        return new Promise((res, rej) => { const t = db.transaction(ST, 'readwrite'); t.objectStore(ST).delete(id); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    }

    /* Traducción automática del título (español -> inglés) */
    
    async function traducirAIngles(texto) {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 8000);
        try {
            const url = 'https://api.mymemory.translated.net/get?langpair=es|en&q=' + encodeURIComponent(texto);
            const r = await fetch(url, { signal: ctl.signal });
            const j = await r.json();
            const out = j && j.responseData && String(j.responseData.translatedText || '').trim();
            if (!r.ok || !j || Number(j.responseStatus) !== 200 || !out || /MYMEMORY WARNING|INVALID|QUERY LENGTH/i.test(out)) return null;
            return out;
        } catch (e) { return null; } finally { clearTimeout(t); }
    }

    /* Acceso a archivos del proyecto (solo con la carpeta connectada) */

    async function dirDe(partes, crear) {
        let d = root;
        for (const p of partes) d = await d.getDirectoryHandle(p, { create: !!crear });
        return d;
    }
    async function existe(dir, nombre) {
        try { await dir.getFileHandle(nombre); return true; } catch (e) { return false; }
    }
    async function escribir(dir, nombre, contenido) {
        const fh = await dir.getFileHandle(nombre, { create: true });
        const w = await fh.createWritable();
        await w.write(contenido);
        await w.close();
    }
    async function nombreLibre(dir, base, ext) {
        let n = `${base}.${ext}`, i = 2;
        while (await existe(dir, n)) n = `${base} (${i++}).${ext}`;
        return n;
    }
    function descargar(nombre, blob) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = nombre;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    /* Certificados.json */

    function normalizar(j) {
        const lista = Array.isArray(j) ? j : (j && j.certificados) || [];
        return { certificados: lista.map((c) => ({
            id: c.id || slug(`${c.institucion}-${c.titulo && c.titulo.es}`),
            institucion: c.institucion || '',
            icono: c.icono || 'award-fill',
            titulo: { es: (c.titulo && c.titulo.es) || '', en: (c.titulo && c.titulo.en) || (c.titulo && c.titulo.es) || '' },
            fecha: c.fecha || '',
            tipo: ['constancia', 'asistencia', 'reconocimiento', 'participacion'].includes(c.tipo) ? c.tipo : 'certificado',
            archivo: c.archivo || '',
            ...(c.insignia ? { insignia: c.insignia } : {})
        })) };
    }
    async function leerJsonCarpeta() {
        try {
            const d = await dirDe(JSON_PATH.slice(0, -1), false);
            const f = await (await d.getFileHandle(JSON_PATH.at(-1))).getFile();
            return normalizar(JSON.parse(await f.text()));
        } catch (e) {
            if (e && e.name === 'NotFoundError') return { certificados: [] };
            throw e;
        }
    }
    async function guardarJson() {
        ordenar();
        const d = await dirDe(JSON_PATH.slice(0, -1), true);
        await escribir(d, JSON_PATH.at(-1), JSON.stringify(data, null, 2) + '\n');
    }

    /* Interfaz */

    document.addEventListener('click', (e) => {
        const chip = e.target.closest && e.target.closest('.icon-chip');
        if (!chip) return;
        el.icon.value = chip.dataset.icon;
        el.icon.dispatchEvent(new Event('change', { bubbles: true }));
    });

    function llenarIconos() {
        el.icon.innerHTML = ICONOS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
        /* Guía visual: qué figura es cada ícono (al pulsar uno se elige en el formulario) */
        const guia = document.getElementById('icon-guide');
        if (guia) guia.innerHTML = ICONOS.map(([v, n]) =>
            `<button type="button" class="icon-chip" data-icon="${v}" title="${n}">
                <i class="bi bi-${v}"></i><span>${n}</span></button>`).join('');
    }
    function llenarInstituciones(sel) {
        const opts = instituciones().map((i) => `<option value="${esc(i)}">${esc(i)}</option>`);
        opts.push(`<option value="${NEW}">Otra institución</option>`);
        el.inst.innerHTML = opts.join('');
        if (sel && instituciones().includes(sel)) el.inst.value = sel;
        else if (!instituciones().length) el.inst.value = NEW;
        alternarNueva();
    }
    function alternarNueva() {
        const nueva = el.inst.value === NEW;
        el.instNewBox.hidden = !nueva;
        el.instNew.required = nueva;
    }
    function actualizarBotones() {
        el.publish.hidden = !(root && locales.length);
        el.connect.hidden = !window.showDirectoryPicker;
    }
    function actualizarEstado() {
        if (root) setStatus(true, `Carpeta conectada: "${root.name}" · ${data.certificados.length} publicados` + (locales.length ? ` · ${locales.length} guardados en el navegador` : ''));
        else setStatus(locales.length > 0, locales.length
            ? `${locales.length} certificado(s) guardados en este navegador (se muestran en tu portafolio)`
            : 'No necesitas conectar nada para agregar certificados: se guardan en este navegador.');
        actualizarBotones();
    }
    function dibujarLista() {
        const lista = visibles();
        if (!lista.length) {
            el.list.innerHTML = `<p class="admin-empty">${root ? 'Aún no hay certificados registrados.' : 'Aún no has agregado certificados. Los que agregues aparecerán aquí.'}</p>`;
            return;
        }
        const grupos = {};
        lista.forEach((c) => (grupos[c.institucion] = grupos[c.institucion] || []).push(c));
        const grupoHtml = (inst) => `
            <div class="admin-group">
                <h3><i class="bi bi-building"></i> ${esc(inst)} <small style="color:var(--text-muted);font-weight:400">(${grupos[inst].length})</small></h3>
                ${grupos[inst].map((c) => `
                <div class="admin-item" data-id="${esc(c.id)}">
                    <i class="bi bi-${esc(c.icono)}"></i>
                    <div class="info"><strong>${esc(c.titulo.es)}</strong>
                        <small>${TIPOS[c.tipo] || 'Certificado'} · ${fechaBonita(c.fecha)}${c.insignia ? ' · con insignia' : ''}${c.local ? ' · solo en este navegador' : ''}</small></div>
                    <div class="tools">
                        <button type="button" class="admin-icon-btn" data-act="edit" title="Editar" aria-label="Editar"><i class="bi bi-pencil-fill"></i></button>
                        <button type="button" class="admin-icon-btn" data-act="del" title="Eliminar" aria-label="Eliminar"><i class="bi bi-trash3-fill"></i></button>
                    </div>
                </div>`).join('')}
            </div>`;
        const nombres = Object.keys(grupos).sort(collator.compare);
        const vis = nombres.slice(0, GRUPOS_VISIBLES), extra = nombres.slice(GRUPOS_VISIBLES);
        let html = vis.map(grupoHtml).join('');
        if (extra.length) {
            html += `<div id="list-extra"${listaAbierta ? '' : ' hidden'}>${extra.map(grupoHtml).join('')}</div>
                <div class="admin-more"><button type="button" id="list-more" class="btn-outline-rose cert-more-btn${listaAbierta ? ' is-open' : ''}" aria-expanded="${listaAbierta}">
                    <span>${listaAbierta ? 'Ver menos' : 'Ver más'}</span><i class="bi bi-chevron-down"></i></button></div>`;
        }
        el.list.innerHTML = html;
    }
    function limpiarFormulario() {
        editingId = null;
        el.form.reset();
        el.formTitle.textContent = 'Nuevo certificado';
        el.saveText.textContent = 'Guardar certificado';
        el.cancel.hidden = true;
        el.pdfHint.textContent = '';
        el.badgeHint.textContent = '';
        el.pdf.required = true;
        llenarInstituciones();
    }
    function editar(id) {
        const c = visibles().find((x) => x.id === id);
        if (!c) return;
        editingId = id;
        llenarInstituciones(c.institucion);
        el.tipo.value = c.tipo;
        el.fecha.value = c.fecha;
        el.es.value = c.titulo.es;
        if (![...el.icon.options].some((o) => o.value === c.icono))
            el.icon.insertAdjacentHTML('beforeend', `<option value="${esc(c.icono)}">${esc(c.icono)}</option>`);
        el.icon.value = c.icono;
        el.pdf.value = ''; el.badge.value = '';
        el.pdf.required = false;
        el.pdfHint.textContent = c.archivo ? `Actual: ${c.archivo} (déjalo vacío para conservarlo)` : '';
        el.badgeHint.textContent = c.insignia ? `Actual: ${c.insignia} (déjalo vacío para conservarla)` : '';
        el.formTitle.textContent = 'Editar certificado';
        el.saveText.textContent = 'Guardar cambios';
        el.cancel.hidden = false;
        el.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const referenciado = (ruta, exceptoId) => todos().some((c) => c.id !== exceptoId && (c.archivo === ruta || c.insignia === ruta));

    async function eliminar(id) {
        const c = visibles().find((x) => x.id === id);
        if (!c || !confirm(`¿Eliminar "${c.titulo.es}" de ${c.institucion}?`)) return;
        try {
            if (c.local) {
                await dbBorrar(id);
                locales = locales.filter((x) => x.id !== id);
            } else {
                data.certificados = data.certificados.filter((x) => x.id !== id);
                await guardarJson();
                const borrar = [c.archivo, c.insignia].filter((r) => r && !referenciado(r, id));
                if (borrar.length && confirm('¿Borrar también los archivos (PDF/insignia) de este certificado de tu carpeta?')) {
                    for (const ruta of borrar) {
                        try {
                            const partes = ruta.split('/');
                            const d = await dirDe(partes.slice(0, -1), false);
                            await d.removeEntry(partes.at(-1));
                        } catch (e) { /* si ya no existe, se ignora */ }
                    }
                }
            }
            mensaje('Certificado eliminado.', 'ok', 3000);
        } catch (e) { mensaje('No se pudo eliminar: ' + e.message, 'err'); }
        if (editingId === id) limpiarFormulario();
        llenarInstituciones(el.inst.value);
        dibujarLista();
        actualizarEstado();
    }

    /* Guardar (alta / edición) */

    const rutaDestino = (inst, prefijo, titulo, file) =>
        [...PDF_ROOT, limpiarNombre(inst), `${limpiarNombre(`${prefijo} - (${titulo})`)}.${extDe(file)}`].join('/');

    function rutaUnica(ruta, exceptoId) {
        const m = /^(.*)(\.[^./]+)$/.exec(ruta);
        let n = ruta, i = 2;
        while (referenciado(n, exceptoId)) n = `${m[1]} (${i++})${m[2]}`;
        return n;
    }
    async function subirACarpeta(file, inst, prefijo, titulo) {
        const ruta = [...PDF_ROOT, limpiarNombre(inst)];
        const d = await dirDe(ruta, true);
        const nombre = await nombreLibre(d, limpiarNombre(`${prefijo} - (${titulo})`), extDe(file));
        await escribir(d, nombre, file);
        return [...ruta, nombre].join('/');
    }

    el.form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        mensaje('');
        const inst = limpiarNombre(el.inst.value === NEW ? el.instNew.value : el.inst.value);
        const es = el.es.value.trim();
        if (!inst || !es) { mensaje('Escribe la institución y el nombre del certificado.', 'err'); return; }
        const previo = editingId ? todos().find((x) => x.id === editingId) : null;
        const pdf = el.pdf.files[0], insignia = el.badge.files[0];
        if (!previo && !pdf) { mensaje('Selecciona el archivo del certificado.', 'err'); return; }
        const enCarpeta = !!root && !(previo && previo.local);

        el.save.disabled = true;
        try {
            const reg = {
                id: previo ? previo.id : '',
                institucion: inst,
                icono: el.icon.value,
                titulo: { es, en: es },
                fecha: el.fecha.value || '',
                tipo: el.tipo.value,
                archivo: previo ? previo.archivo : ''
            };
            if (previo && previo.insignia) reg.insignia = previo.insignia;
            if (previo && previo.local) { reg.archivoBlob = previo.archivoBlob; reg.insigniaBlob = previo.insigniaBlob; }

            let aviso = '';
            const yaTraducido = previo && previo.titulo.es === es && previo.titulo.en && previo.titulo.en !== previo.titulo.es;
            if (yaTraducido) reg.titulo.en = previo.titulo.en;
            else {
                const en = await traducirAIngles(es);
                if (en) reg.titulo.en = en;
                else aviso = ' No pude traducir el título al inglés (¿sin internet?): en inglés se verá en español. Edítalo (lápiz) y guárdalo otra vez para reintentarlo.';
            }

            if (!previo) {
                let id = slug(`${inst}-${es}`) || 'cert', n = 2;
                const base = id;
                while (todos().some((c) => c.id === id)) id = `${base}-${n++}`;
                reg.id = id;
            }

            if (enCarpeta) {
                if (pdf) reg.archivo = await subirACarpeta(pdf, inst, inst, es);
                if (insignia) reg.insignia = await subirACarpeta(insignia, inst, 'Insignia', es);
                if (!previo) data.certificados.push(reg);
                else data.certificados[data.certificados.findIndex((c) => c.id === previo.id)] = reg;
                await guardarJson();
                mensaje('Certificado guardado correctamente.' + aviso, aviso ? 'err' : 'ok', aviso ? 9000 : 3000);
            } else {
                if (pdf) { reg.archivo = rutaUnica(rutaDestino(inst, inst, es, pdf), reg.id); reg.archivoBlob = pdf; }
                if (insignia) { reg.insignia = rutaUnica(rutaDestino(inst, 'Insignia', es, insignia), reg.id); reg.insigniaBlob = insignia; }
                await dbGuardar(reg);
                locales = (await dbTodos());
                mensaje('Certificado guardado correctamente.' + aviso, aviso ? 'err' : 'ok', aviso ? 9000 : 3000);
            }
            limpiarFormulario();
            llenarInstituciones(inst);
            dibujarLista();
            actualizarEstado();
        } catch (e) {
            mensaje('No se pudo guardar: ' + (e && e.message ? e.message : e), 'err');
        } finally { el.save.disabled = false; }
    });

    /* Publicar los guardados del navegador en el proyecto */

    async function publicarLocales() {
        if (!root || !locales.length) return;
        el.publish.disabled = true;
        try {
            for (const rec of [...locales]) {
                const reg = sinBlobs(rec);
                for (const [campo, blob] of [['archivo', rec.archivoBlob], ['insignia', rec.insigniaBlob]]) {
                    if (!blob || !reg[campo]) continue;
                    const partes = reg[campo].split('/');
                    const nombre = partes.pop();
                    const m = /^(.*)\.([^.]+)$/.exec(nombre);
                    const d = await dirDe(partes, true);
                    const libre = await nombreLibre(d, m ? m[1] : nombre, m ? m[2] : 'pdf');
                    await escribir(d, libre, blob);
                    reg[campo] = [...partes, libre].join('/');
                }
                let id = reg.id, n = 2;
                while (data.certificados.some((c) => c.id === id)) id = `${reg.id}-${n++}`;
                reg.id = id;
                data.certificados.push(reg);
                await guardarJson();
                await dbBorrar(rec.id);
                locales = locales.filter((x) => x.id !== rec.id);
            }
            mensaje('Publicados en tu proyecto. Recuerda hacer commit y push para que se vean en línea.', 'ok');
        } catch (e) { mensaje('No se pudo publicar: ' + (e && e.message ? e.message : e), 'err'); }
        el.publish.disabled = false;
        llenarInstituciones(el.inst.value);
        dibujarLista();
        actualizarEstado();
    }

    /* Eventos */

    el.inst.addEventListener('change', alternarNueva);
    el.cancel.addEventListener('click', limpiarFormulario);
    el.list.addEventListener('click', (ev) => {
        const more = ev.target.closest('#list-more');
        if (more) {
            const y = more.getBoundingClientRect().top;
            listaAbierta = !listaAbierta;
            dibujarLista();
            const nuevo = $('list-more');
            if (nuevo) window.scrollBy(0, nuevo.getBoundingClientRect().top - y);
            return;
        }
        const b = ev.target.closest('[data-act]');
        if (!b) return;
        const id = b.closest('.admin-item').dataset.id;
        if (b.dataset.act === 'edit') editar(id); else eliminar(id);
    });
    el.publish.addEventListener('click', publicarLocales);

    /* Carpeta recordada: evita volver a elegirla cada vez */

    const idbCarpeta = () => new Promise((res, rej) => {
        const q = indexedDB.open('admin-certificados', 1);
        q.onupgradeneeded = () => q.result.createObjectStore('h');
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
    });
    async function recordar(h) {
        try { const db = await idbCarpeta(); db.transaction('h', 'readwrite').objectStore('h').put(h, 'root'); } catch (e) {}
    }
    async function recordada() {
        try { const db = await idbCarpeta(); return await new Promise((res) => { const r = db.transaction('h').objectStore('h').get('root'); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); }
        catch (e) { return null; }
    }
    async function olvidar() {
        try { const db = await idbCarpeta(); db.transaction('h', 'readwrite').objectStore('h').delete('root'); } catch (e) {}
    }

    async function conectarCon(dir) {
        if (!(await existe(dir, 'index.html'))) {
            mensaje('Esa carpeta no parece ser tu portafolio (no encuentro index.html). Elige la carpeta principal del proyecto.', 'err');
            return false;
        }
        root = dir;
        data = await leerJsonCarpeta();
        ordenar();
        el.connect.innerHTML = '<i class="bi bi-arrow-repeat"></i> Cambiar carpeta';
        llenarInstituciones(el.inst.value === NEW ? undefined : el.inst.value);
        dibujarLista();
        actualizarEstado();
        return true;
    }

    async function conectarCarpeta(forzarElegir) {
        try {
            if (!forzarElegir) {
                const h = await recordada();
                if (h) {
                    try {
                        let perm = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
                        if (perm !== 'granted' && h.requestPermission) perm = await h.requestPermission({ mode: 'readwrite' });
                        if (perm === 'granted' && await conectarCon(h)) return true;
                    } catch (e) { await olvidar(); }
                }
            }
            const dir = await window.showDirectoryPicker({ mode: 'readwrite' });
            if (!(await conectarCon(dir))) return false;
            await recordar(dir);
            return true;
        } catch (e) {
            if (e && e.name !== 'AbortError') mensaje('No se pudo conectar la carpeta: ' + e.message, 'err');
            return false;
        }
    }

    el.connect.addEventListener('click', async () => {
        mensaje('');
        await conectarCarpeta(!!root);
    });

    /* Inicio */

    llenarIconos();
    /* Menús y calendario con el diseño del portafolio */
    const cerrarTodos = (excepto) => document.querySelectorAll('.ui-pop:not([hidden])').forEach((p) => {
        if (p !== excepto && p._cerrar) p._cerrar();
    });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.ui-select, .ui-date')) cerrarTodos(); });

    function parcharValor(campo, alCambiar) {
        const proto = campo instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
        Object.defineProperty(campo, 'value', {
            configurable: true,
            get() { return desc.get.call(campo); },
            set(v) { desc.set.call(campo, v); alCambiar(); }
        });
        const form = campo.form;
        if (form) form.addEventListener('reset', () => setTimeout(alCambiar, 0));
    }
    function envolver(campo) {
        const wrap = document.createElement('div');
        wrap.className = campo instanceof HTMLSelectElement ? 'ui-select' : 'ui-date';
        campo.parentNode.insertBefore(wrap, campo);
        wrap.appendChild(campo);
        campo.classList.add('ui-native');
        campo.tabIndex = -1;
        campo.setAttribute('aria-hidden', 'true');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'form-input ui-select-btn';
        btn.setAttribute('aria-expanded', 'false');
        wrap.appendChild(btn);
        const etiqueta = campo.id && document.querySelector(`label[for="${campo.id}"]`);
        if (etiqueta) etiqueta.addEventListener('click', (e) => { e.preventDefault(); btn.focus(); });
        return { wrap, btn };
    }
    function colocar(wrap, btn, alto) {
        const r = btn.getBoundingClientRect();
        const abajo = window.innerHeight - r.bottom, arriba = r.top;
        wrap.classList.toggle('arriba', abajo < alto && arriba > abajo);
    }

    function menuPersonalizado(sel) {
        const { wrap, btn } = envolver(sel);
        btn.setAttribute('aria-haspopup', 'listbox');
        btn.innerHTML = '<span class="ui-select-label"></span><i class="bi bi-chevron-down"></i>';
        const lista = document.createElement('ul');
        lista.className = 'ui-pop ui-list';
        lista.setAttribute('role', 'listbox');
        lista.hidden = true;
        wrap.appendChild(lista);
        let activo = -1;

        function sync() {
            const o = sel.options[sel.selectedIndex];
            btn.querySelector('.ui-select-label').textContent = o ? o.textContent.trim() : '';
            [...lista.children].forEach((li, i) => {
                li.classList.toggle('is-selected', i === sel.selectedIndex);
                li.setAttribute('aria-selected', String(i === sel.selectedIndex));
            });
        }
        function construir() {
            lista.innerHTML = [...sel.options].map((o, i) =>
                `<li role="option" data-i="${i}"><span>${esc(o.textContent.trim())}</span><i class="bi bi-check2"></i></li>`).join('');
            sync();
        }
        function marcar(i) {
            activo = Math.max(0, Math.min(sel.options.length - 1, i));
            [...lista.children].forEach((li, k) => li.classList.toggle('is-active', k === activo));
            const li = lista.children[activo];
            if (li) li.scrollIntoView({ block: 'nearest' });
        }
        function cerrar() { lista.hidden = true; wrap.classList.remove('abierto'); btn.setAttribute('aria-expanded', 'false'); }
        function abrir() {
            cerrarTodos(lista);
            colocar(wrap, btn, 280);
            lista.hidden = false;
            wrap.classList.add('abierto');
            btn.setAttribute('aria-expanded', 'true');
            marcar(sel.selectedIndex);
        }
        function elegir(i) {
            sel.selectedIndex = i;
            sync();
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            cerrar();
            btn.focus();
        }
        lista._cerrar = cerrar;
        btn.addEventListener('click', () => (lista.hidden ? abrir() : cerrar()));
        lista.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) elegir(+li.dataset.i); });
        lista.addEventListener('mousemove', (e) => { const li = e.target.closest('li'); if (li) marcar(+li.dataset.i); });
        btn.addEventListener('keydown', (e) => {
            const abierto = !lista.hidden;
            if (e.key === 'Escape' && abierto) { e.preventDefault(); cerrar(); }
            else if (e.key === 'Tab') cerrar();
            else if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                if (!abierto) abrir(); else marcar(activo + (e.key === 'ArrowDown' ? 1 : -1));
            } else if (e.key === 'Home' && abierto) { e.preventDefault(); marcar(0); }
            else if (e.key === 'End' && abierto) { e.preventDefault(); marcar(sel.options.length - 1); }
            else if ((e.key === 'Enter' || e.key === ' ') && abierto) { e.preventDefault(); elegir(activo); }
        });
        new MutationObserver(construir).observe(sel, { childList: true });
        parcharValor(sel, sync);
        construir();
    }

    const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const DIAS_CORTOS = ['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá'];
    const dos = (n) => String(n).padStart(2, '0');

    function calendarioPersonalizado(inp) {
        const { wrap, btn } = envolver(inp);
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.innerHTML = '<span class="ui-select-label"></span><i class="bi bi-calendar-event"></i>';
        const pop = document.createElement('div');
        pop.className = 'ui-pop ui-cal';
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-label', 'Calendario');
        pop.hidden = true;
        wrap.appendChild(pop);

        const hoy = new Date();
        let vy = hoy.getFullYear(), vm = hoy.getMonth(), modo = 'dias';
        const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

        function sync() {
            const m = ISO.exec(inp.value);
            const l = btn.querySelector('.ui-select-label');
            l.textContent = m ? `${m[3]}/${m[2]}/${m[1]}` : 'dd/mm/aaaa';
            l.classList.toggle('ui-vacio', !m);
        }
        function irAValor() {
            const m = ISO.exec(inp.value);
            if (m) { vy = +m[1]; vm = +m[2] - 1; } else { vy = hoy.getFullYear(); vm = hoy.getMonth(); }
            modo = 'dias';
        }
        function fijar(iso) {
            inp.value = iso;
            sync();
            inp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        function dibujar() {
            const sel = ISO.exec(inp.value);
            const selIso = sel ? sel[0] : '';
            const hoyIso = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`;
            let titulo, cuerpo;
            if (modo === 'dias') {
                titulo = `${MESES_LARGOS[vm]} ${vy}`;
                const primero = new Date(vy, vm, 1).getDay();
                let celdas = DIAS_CORTOS.map((d) => `<span class="ui-dow">${d}</span>`).join('');
                for (let i = 0; i < 42; i++) {
                    const f = new Date(vy, vm, 1 - primero + i);
                    const iso = `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
                    const cls = ['ui-day', f.getMonth() !== vm ? 'fuera' : '', iso === hoyIso ? 'hoy' : '', iso === selIso ? 'sel' : ''].join(' ').trim();
                    celdas += `<button type="button" class="${cls}" data-iso="${iso}" aria-label="${f.getDate()} de ${MESES_LARGOS[f.getMonth()]} de ${f.getFullYear()}">${f.getDate()}</button>`;
                }
                cuerpo = `<div class="ui-grid">${celdas}</div>`;
            } else if (modo === 'meses') {
                titulo = String(vy);
                cuerpo = `<div class="ui-grid ui-grid-3">${MESES_CORTOS.map((m, i) =>
                    `<button type="button" class="ui-chip${i === vm ? ' sel' : ''}" data-mes="${i}">${m}</button>`).join('')}</div>`;
            } else {
                const base = Math.floor(vy / 12) * 12;
                titulo = `${base} – ${base + 11}`;
                cuerpo = `<div class="ui-grid ui-grid-3">${Array.from({ length: 12 }, (_, i) => base + i).map((y) =>
                    `<button type="button" class="ui-chip${y === vy ? ' sel' : ''}" data-anio="${y}">${y}</button>`).join('')}</div>`;
            }
            pop.innerHTML = `
                <div class="ui-cal-head">
                    <button type="button" class="ui-nav" data-nav="-1" aria-label="Anterior"><i class="bi bi-chevron-left"></i></button>
                    <button type="button" class="ui-title" data-titulo>${titulo} <i class="bi bi-chevron-down"></i></button>
                    <button type="button" class="ui-nav" data-nav="1" aria-label="Siguiente"><i class="bi bi-chevron-right"></i></button>
                </div>
                ${cuerpo}
                <div class="ui-cal-foot">
                    <button type="button" class="ui-link" data-borrar>Borrar</button>
                    <button type="button" class="ui-link" data-hoy>Hoy</button>
                </div>`;
        }
        function cerrar() { pop.hidden = true; wrap.classList.remove('abierto'); btn.setAttribute('aria-expanded', 'false'); }
        function abrir() {
            cerrarTodos(pop);
            irAValor();
            dibujar();
            colocar(wrap, btn, 380);
            pop.hidden = false;
            wrap.classList.add('abierto');
            btn.setAttribute('aria-expanded', 'true');
        }
        pop._cerrar = cerrar;
        btn.addEventListener('click', () => (pop.hidden ? abrir() : cerrar()));
        btn.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Tab') cerrar(); });
        pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cerrar(); btn.focus(); } });
        pop.addEventListener('click', (e) => {
            const t = e.target.closest('button');
            if (!t) return;
            if (t.dataset.iso) { fijar(t.dataset.iso); cerrar(); btn.focus(); return; }
            if (t.dataset.nav) {
                const n = +t.dataset.nav;
                if (modo === 'dias') { vm += n; if (vm < 0) { vm = 11; vy--; } if (vm > 11) { vm = 0; vy++; } }
                else if (modo === 'meses') vy += n;
                else vy += 12 * n;
            } else if ('titulo' in t.dataset) modo = modo === 'dias' ? 'meses' : (modo === 'meses' ? 'anios' : 'dias');
            else if (t.dataset.mes) { vm = +t.dataset.mes; modo = 'dias'; }
            else if (t.dataset.anio) { vy = +t.dataset.anio; modo = 'meses'; }
            else if ('hoy' in t.dataset) { fijar(`${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`); cerrar(); btn.focus(); return; }
            else if ('borrar' in t.dataset) { fijar(''); cerrar(); btn.focus(); return; }
            dibujar();
        });
        parcharValor(inp, sync);
        sync();
    }

    el.form.closest('.glass-card').classList.add('admin-form-card');   // para que los menús queden por encima de la lista
    [el.inst, el.tipo, el.icon].forEach(menuPersonalizado);
    calendarioPersonalizado(el.fecha);

    llenarInstituciones();
    actualizarEstado();
    dibujarLista();
    (async () => {
        try { locales = await dbTodos(); } catch (e) { locales = []; }
        try {
            const r = await fetch(JSON_PATH.join('/'), { cache: 'no-store' });
            if (r.ok && !root) data = normalizar(await r.json());
        } catch (e) { /* sin servidor: se ignora */ }
        ordenar();
        llenarInstituciones();
        dibujarLista();
        actualizarEstado();
    })();
})();