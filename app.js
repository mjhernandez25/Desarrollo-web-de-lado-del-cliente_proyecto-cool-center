const $ = s => document.querySelector(s);
const dinero = n => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const limpiar = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const avisar = text => window.Toastify && Toastify({ text, duration: 2500 }).showToast();

/*  IndexedDB  */
let db;
const abrirDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('coolcenter', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('usuarios', { keyPath: 'email' });
    r.result.createObjectStore('carritos', { keyPath: 'email' });
    r.result.createObjectStore('mensajes', { autoIncrement: true });
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const operar = (tabla, modo, accion) => new Promise((ok, no) => {
  const t = db.transaction(tabla, modo);
  const r = accion(t.objectStore(tabla));
  t.oncomplete = () => ok(r.result);
  t.onerror = t.onabort = () => no(t.error || r.error);
});

/*  Contraseña cifrada  */
async function cifrar(clave, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sal, iterations: 100000, hash: 'SHA-256' }, k, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}

/*  productos ajax  */
function pedirProductos() {
  const convertir = ({ campos, filas }) =>
    filas.map((f, i) => ({ id: i + 1, ...Object.fromEntries(campos.map((c, j) => [c, f[j]])) }));
  if (window.PRODUCTOS_JSON) return Promise.resolve(convertir(window.PRODUCTOS_JSON));
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('GET', 'productos.json');
    x.onload = () => x.status === 200 ? ok(convertir(JSON.parse(x.responseText))) : no();
    x.onerror = no;
    x.send();
  });
}

let catalogo = [], usuario = null, carrito = {}, elegido = null, turno = 0;

const renderIcono = (icono, alt = '') =>
  /\.(png|jpe?g|webp|svg|gif)$/i.test(icono)
    ? `<img src="${icono}" alt="${alt}" loading="lazy">`
    : icono;

async function pintarInventario() {
  const actual = ++turno;
  try {
    const productos = await pedirProductos();
    if (actual !== turno) return;

    const q = limpiar($('#buscar').value.trim()), cat = $('#categoria').value;
    const lista = productos.filter(p =>
      (!cat || p.categoria === cat) && limpiar(`${p.nombre} ${p.marca} ${p.categoria}`).includes(q));
    $('#estado').textContent = lista.length ? `${lista.length} productos` : 'Sin resultados. Prueba con otra palabra.';
    $('#lista').innerHTML = lista.map(p => `
      <article class="producto">
        <div class="icono" aria-hidden="true">${renderIcono(p.icono, p.nombre)}</div>
        <h2>${p.nombre}</h2>
        <small>${p.categoria}, ${p.marca}</small>
        <strong>${dinero(p.precio)}</strong>
        <button data-a="agregar" data-id="${p.id}">Agregar al carrito</button>
        <button class="sec" data-a="detalle" data-id="${p.id}">Ver detalles</button>
      </article>`).join('');
  } catch {
    $('#estado').textContent = 'No se pudo cargar productos.json. Abre el proyecto con un servidor local (Live Server).';
  }
}

/*  carrito  */
function contar() {
  $('#cuenta').textContent = Object.values(carrito).reduce((a, b) => a + b, 0);
}
async function guardarCarrito() {
  contar();
  await operar('carritos', 'readwrite', s => s.put({ email: usuario.email, items: carrito }));
}
function pintarCarrito() {
  let total = 0;
  const filas = Object.entries(carrito).map(([id, n]) => {
    const p = catalogo.find(x => x.id == id);
    if (!p) return '';
    total += p.precio * n;
    return `<div class="item"><span>${renderIcono(p.icono, p.nombre)} ${p.nombre}<br><small>${dinero(p.precio)} c/u</small></span>
      <input type="number" min="1" max="${p.stock}" value="${n}" data-id="${id}" aria-label="Cantidad de ${p.nombre}">
      <strong>${dinero(p.precio * n)}</strong>
      <button class="sec" data-a="quitar" data-id="${id}">Quitar</button></div>`;
  }).join('');
  $('#items').innerHTML = filas
    ? `${filas}<h2>Total: ${dinero(total)}</h2><button class="sec" data-a="vaciar">Vaciar carrito</button>`
    : '<p>Tu carrito está vacío. <a href="#inventario">Ver inventario</a></p>';
}

/*  Contacto  */
function prepararContacto() {
  const f = $('#fContacto'), p = catalogo.find(x => x.id === elegido);
  elegido = null;
  f.reset();
  $('#okContacto').textContent = '';
  f.elements.nombre.value = usuario.nombre;
  f.elements.email.value = usuario.email;
  $('#ficha').innerHTML = '';
  if (!p) return;
  const etiquetas = { categoria: 'Categoría', marca: 'Marca', modelo: 'Modelo', capacidad: 'Capacidad', potencia: 'Potencia', voltaje: 'Voltaje', color: 'Color', garantia: 'Garantía', stock: 'Existencias' };
  $('#ficha').innerHTML = `<h2>${renderIcono(p.icono, p.nombre)} ${p.nombre}</h2><p><strong>${dinero(p.precio)}</strong></p><table>${
    Object.entries(etiquetas).map(([k, t]) => `<tr><th>${t}</th><td>${p[k]}</td></tr>`).join('')}</table>`;
  f.elements.mensaje.value = `Hola, me interesa el producto "${p.nombre}" (${p.marca} ${p.modelo}). ¿Me pueden enviar más información?`;
}

/*  navegación  */
function navegar() {
  let pag = location.hash.slice(1) || 'inicio';
  if (!['login', 'registro', 'inicio', 'inventario', 'contacto', 'carrito'].includes(pag)) pag = 'inicio';
  if (!usuario && pag !== 'registro') pag = 'login';
  if (usuario && (pag === 'login' || pag === 'registro')) pag = 'inicio';
  document.querySelectorAll('section').forEach(s => s.hidden = s.id !== pag);
  $('#nav').hidden = !usuario;
  if (usuario) $('#saludo').textContent = `Bienvenido, ${usuario.nombre}`;
  if (pag === 'inventario') pintarInventario();
  if (pag === 'carrito') pintarCarrito();
  if (pag === 'contacto') prepararContacto();
  scrollTo(0, 0);
}
async function entrar(u) {
  usuario = { nombre: u.nombre, email: u.email };
  carrito = (await operar('carritos', 'readonly', s => s.get(u.email)))?.items || {};
  contar();
  try { sessionStorage.setItem('cc_sesion', u.email); } catch {}
}

/*  Eventos  */
$('#fRegistro').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f)), error = $('#eRegistro');
  error.textContent = '';
  if (!d.nombre.trim()) return error.textContent = 'Escribe tu nombre.';
  if (d.password !== d.confirmar) return error.textContent = 'Las contraseñas no coinciden.';
  const sal = crypto.getRandomValues(new Uint8Array(16));
  try {
    const nuevo = { nombre: d.nombre.trim(), email: d.email.toLowerCase(), telefono: d.telefono, sal, password: await cifrar(d.password, sal) };
    await operar('usuarios', 'readwrite', s => s.add(nuevo));
  } catch (err) {
    return error.textContent = err?.name === 'ConstraintError' ? 'Ese correo ya está registrado.' : 'No se pudo guardar el registro.';
  }
  f.reset();
  avisar('Registro exitoso');
  setTimeout(() => location.hash = 'login', 1500);
};
$('#fLogin').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  const u = await operar('usuarios', 'readonly', s => s.get(d.email.toLowerCase()));
  if (!u || u.password !== await cifrar(d.password, u.sal))
    return $('#eLogin').textContent = 'Correo o contraseña incorrectos.';
  $('#eLogin').textContent = '';
  f.reset();
  await entrar(u);
  location.hash = 'inicio';
};
$('#fContacto').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f));
  if (!d.nombre.trim() || !d.mensaje.trim()) return $('#okContacto').textContent = 'Completa todos los campos.';
  await operar('mensajes', 'readwrite', s => s.add({ ...d, fecha: new Date().toISOString() }));
  f.elements.mensaje.value = '';
  $('#okContacto').textContent = '✔ Tu mensaje se envió correctamente.';
  avisar('Mensaje enviado');
};
$('#salir').onclick = () => {
  usuario = null; carrito = {}; contar();
  try { sessionStorage.removeItem('cc_sesion'); } catch {}
  location.hash = 'login';
};
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const id = Number(b.dataset.id), accion = b.dataset.a;
  if (accion === 'detalle') { elegido = id; location.hash = 'contacto'; return; }
  if (accion === 'agregar') {
    const p = catalogo.find(x => x.id === id);
    if ((carrito[id] || 0) >= p.stock) return avisar('No hay más existencias');
    carrito[id] = (carrito[id] || 0) + 1;
    avisar('Agregado al carrito');
  }
  if (accion === 'quitar') delete carrito[id];
  if (accion === 'vaciar') carrito = {};
  await guardarCarrito();
  if (accion !== 'agregar') pintarCarrito();
});
$('#items').onchange = async e => {
  const i = e.target;
  carrito[i.dataset.id] = Math.min(Math.max(Math.floor(i.value) || 1, 1), Number(i.max));
  await guardarCarrito();
  pintarCarrito();
};
$('#buscar').oninput = $('#categoria').onchange = pintarInventario;

(async () => {
  try {
    db = await abrirDB();
  } catch {
    $('#login').hidden = false;
    return $('#eLogin').textContent = 'Tu navegador no permite usar IndexedDB.';
  }
  try {
    catalogo = await pedirProductos();
    new Set(catalogo.map(p => p.categoria)).forEach(c => $('#categoria').add(new Option(c)));
  } catch {}
  try {
    const u = await operar('usuarios', 'readonly', s => s.get(sessionStorage.getItem('cc_sesion')));
    if (u) await entrar(u);
  } catch {}
  addEventListener('hashchange', navegar);
  navegar();
})();
