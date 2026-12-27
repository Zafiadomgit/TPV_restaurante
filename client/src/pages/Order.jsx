import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { calcularTotales } from "../totales.js";
import { getIdioma, guardarIdioma } from "../idioma.js";
import { getSede, guardarSede } from "../sede.js";
import { t, conIdioma } from "../textos.js";
import { formatEuros } from "../format.js";
import MenuItemCard from "../components/MenuItemCard.jsx";
import CartSidebar from "../components/CartSidebar.jsx";
import Personalizar from "../components/Personalizar.jsx";
import MenuWizard from "../components/MenuWizard.jsx";
import SelectorIdioma from "../components/SelectorIdioma.jsx";
import UpsellComplementos from "../components/UpsellComplementos.jsx";
import SelectorSede from "../components/SelectorSede.jsx";
import KioskCabecera from "../components/KioskCabecera.jsx";
import Salvapantallas from "../components/Salvapantallas.jsx";
import { rectDeFoto, volarAlPedido } from "../efectosAnadir.js";
import { useInactividad } from "../useInactividad.js";

const CATEGORIA_UPSELL = "Complementos";

// Fondo de la pantalla de elegir idioma: el vídeo real del asador que
// aportó el dueño, a pantalla completa (WebM VP9 + MP4 H.264 de respaldo;
// el póster es un fotograma). El vídeo montado con HyperFrames va aparte,
// como salvapantallas (components/Salvapantallas.jsx).
const VIDEO_BIENVENIDA_WEBM = "/video/kebab-asador.webm";
const VIDEO_BIENVENIDA_MP4 = "/video/kebab-asador.mp4";
const POSTER_BIENVENIDA = "/video/kebab-asador-poster.webp";
// Salvapantallas: sale al abrir el kiosco y tras este tiempo sin tocar la
// pantalla. Si hay un pedido a medias se espera más, y al saltar se
// descarta (el cliente se ha ido) para que el siguiente empiece de cero.
const INACTIVIDAD_SIN_PEDIDO_MS = 60 * 1000;
const INACTIVIDAD_CON_PEDIDO_MS = 3 * 60 * 1000;
// Fondo de la pantalla "¿Dónde vas a comer hoy?".
const FONDO_INICIO = "/menu/fondo-inicio.webp";
// Fotos de las dos tarjetas de "¿Dónde vas a comer hoy?" — reutilizan las
// fotos de producto ya subidas (ver menu_imagenes.sql), no son fotos nuevas.
const FOTO_COMER_AQUI = "/menu/ensalada-cocktail.webp";
const FOTO_PARA_LLEVAR = "/menu/patatas-deluxe.webp";

// Lo que ve el personal (cocina/historial/caja) en order.mesa se guarda
// SIEMPRE en español, sin importar el idioma que elija el cliente en
// pantalla — de esto depende también el color por origen en /cocina
// (.kds-ticket-llevar busca exactamente "Para llevar"). Para lo que se
// le muestra al cliente se usa TIPO_SERVICIO_DISPLAY (textos.js) aparte.
const TIPO_SERVICIO_LABEL = {
  aqui: "Comer aquí",
  llevar: "Para llevar",
};

function nuevoLineId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `line-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Order() {
  const navigate = useNavigate();
  const [paso, setPaso] = useState("bienvenida");
  const [tipoServicio, setTipoServicio] = useState(null);
  const [menu, setMenu] = useState([]);
  const [categoriaActiva, setCategoriaActiva] = useState("");
  const [items, setItems] = useState([]);
  const [notasGenerales, setNotasGenerales] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [productoPersonalizando, setProductoPersonalizando] = useState(null);
  const [productoEnWizard, setProductoEnWizard] = useState(null);
  const [idioma, setIdioma] = useState(() => getIdioma());
  const [tiempoEsperaMinutos, setTiempoEsperaMinutos] = useState(null);
  const [mostrarUpsell, setMostrarUpsell] = useState(false);
  const [upsellVisto, setUpsellVisto] = useState(false);
  const [confirmandoCancelar, setConfirmandoCancelar] = useState(false);
  const [sede, setSede] = useState(() => getSede());
  // Aviso "✓ X añadido a tu pedido" que salta cada vez que algo entra en
  // el carrito (a petición del cliente, efecto al añadir producto).
  const [avisoAnadido, setAvisoAnadido] = useState(null);
  const [salvapantallas, setSalvapantallas] = useState(true);

  useEffect(() => {
    if (!avisoAnadido) return undefined;
    const id = setTimeout(() => setAvisoAnadido(null), 1800);
    return () => clearTimeout(id);
  }, [avisoAnadido]);

  // De dónde sale el vuelo "al pedido": la foto de la tarjeta que se tocó.
  // Se guarda al tocar y se usa cuando el producto entra de verdad en el
  // pedido (al momento si es directo, o al confirmar el modal/asistente).
  const origenVuelo = useRef(null);

  const avisarAnadido = (producto, cantidad = 1) => {
    setAvisoAnadido({ producto, cantidad, clave: Date.now() });
    const origen = origenVuelo.current;
    origenVuelo.current = null;
    // Tras el render: el carrito/"Finalizar pedido" ya está en pantalla
    // (al volver del asistente a pantalla completa, el carrito se monta en
    // este mismo render).
    requestAnimationFrame(() => volarAlPedido(producto.imagen, origen));
  };

  const cambiarIdioma = (nuevo) => {
    setIdioma(nuevo);
    guardarIdioma(nuevo);
  };

  // Elegir idioma en la pantalla de bienvenida es lo que lleva a la
  // sección de empezar el pedido (a petición del cliente) — no hace
  // falta un botón "continuar" aparte.
  const elegirIdiomaInicial = (nuevo) => {
    cambiarIdioma(nuevo);
    setPaso("inicio");
  };

  useEffect(() => {
    api
      .getMenu()
      .then((data) => {
        setMenu(data);
        if (data.length > 0) setCategoriaActiva(data[0].categoria);
      })
      .catch(() => setError("No se pudo cargar el menú"))
      .finally(() => setCargando(false));
    api
      .getAjustes(sede)
      .then((data) => setTiempoEsperaMinutos(data.tiempoEsperaMinutos))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const elegirTipoServicio = (tipo) => {
    setTipoServicio(tipo);
    setPaso("categorias");
  };

  const elegirCategoria = (categoria) => {
    setCategoriaActiva(categoria);
    setPaso("menu");
  };

  // Pide confirmación antes de tirar el pedido — un toque accidental en
  // "Cancelar pedido" no debe borrar sin avisar lo que el cliente ya
  // había añadido al carrito.
  const pedirConfirmacionCancelar = () => setConfirmandoCancelar(true);

  // Deja el kiosco listo para el siguiente cliente: pedido vacío y en la
  // pantalla de elegir idioma.
  const reiniciarPedido = () => {
    setItems([]);
    setNotasGenerales("");
    setTipoServicio(null);
    setPaso("bienvenida");
    setUpsellVisto(false);
    setMostrarUpsell(false);
    setAvisoAnadido(null);
    setConfirmandoCancelar(false);
    setProductoPersonalizando(null);
    setProductoEnWizard(null);
  };

  // A petición del cliente: cancelar vuelve a la pantalla de elegir idioma
  // (bienvenida), no a "¿Dónde vas a comer hoy?" — el siguiente cliente
  // empieza siempre desde el principio.
  const confirmarCancelar = reiniciarPedido;

  // Sin tocar la pantalla un rato → vuelve el salvapantallas. Con el pedido
  // ya enviándose no se toca nada.
  const pedidoAMedias = paso !== "bienvenida" || items.length > 0;
  useInactividad(
    pedidoAMedias ? INACTIVIDAD_CON_PEDIDO_MS : INACTIVIDAD_SIN_PEDIDO_MS,
    () => {
      reiniciarPedido();
      setSalvapantallas(true);
    },
    !salvapantallas && !enviando
  );

  const onAddProducto = (producto, tarjeta) => {
    origenVuelo.current = rectDeFoto(tarjeta);
    if (producto.modificadores) {
      // "¿En menú o no?" (Kebab, Dürüm, Lahmacum...): un producto con un
      // paso "menu" en sus modificadores abre el asistente a pantalla
      // completa (MenuWizard.jsx) en vez del modal normal — se detecta
      // por el propio producto, no por la categoría que se esté
      // mirando, para que funcione igual venga de donde venga (rejilla
      // de categoría, upsell de Complementos...).
      const tieneOpcionMenu = producto.modificadores.some((paso) => paso.id === "menu");
      if (tieneOpcionMenu) {
        setProductoEnWizard(producto);
        return;
      }
      setProductoPersonalizando(producto);
      return;
    }
    avisarAnadido(producto);
    setItems((prev) => {
      const existente = prev.find((i) => i.productId === producto.id && !i.modificadoresTexto);
      if (existente) {
        return prev.map((i) =>
          i.lineId === existente.lineId ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      return [
        ...prev,
        {
          lineId: nuevoLineId(),
          productId: producto.id,
          nombre: producto.nombre,
          nombreEn: producto.nombreEn,
          precio: producto.precio,
          cantidad: 1,
          notas: "",
          modificadores: null,
          modificadoresTexto: "",
        },
      ];
    });
  };

  const confirmarPersonalizacion = ({ seleccion, cantidad, precioUnidad, modificadoresTexto }) => {
    const producto = productoPersonalizando;
    setItems((prev) => [
      ...prev,
      {
        lineId: nuevoLineId(),
        productId: producto.id,
        nombre: producto.nombre,
        nombreEn: producto.nombreEn,
        precio: precioUnidad,
        cantidad,
        notas: "",
        modificadores: seleccion,
        modificadoresTexto,
      },
    ]);
    setProductoPersonalizando(null);
    avisarAnadido(producto, cantidad);
  };

  const confirmarMenuWizard = ({ seleccion, cantidad, precioUnidad, modificadoresTexto }) => {
    const producto = productoEnWizard;
    setItems((prev) => [
      ...prev,
      {
        lineId: nuevoLineId(),
        productId: producto.id,
        nombre: producto.nombre,
        nombreEn: producto.nombreEn,
        precio: precioUnidad,
        cantidad,
        notas: "",
        modificadores: seleccion,
        modificadoresTexto,
      },
    ]);
    setProductoEnWizard(null);
    avisarAnadido(producto, cantidad);
  };

  const increase = (lineId) =>
    setItems((prev) => prev.map((i) => (i.lineId === lineId ? { ...i, cantidad: i.cantidad + 1 } : i)));

  const decrease = (lineId) =>
    setItems((prev) =>
      prev.map((i) => (i.lineId === lineId ? { ...i, cantidad: i.cantidad - 1 } : i)).filter((i) => i.cantidad > 0)
    );

  const remove = (lineId) => setItems((prev) => prev.filter((i) => i.lineId !== lineId));

  const notaChange = (lineId, notas) =>
    setItems((prev) => prev.map((i) => (i.lineId === lineId ? { ...i, notas } : i)));

  const { subtotal, iva, total } = useMemo(() => calcularTotales(items), [items]);

  // Unidades de cada producto ya en el pedido (sumando todas sus líneas) —
  // la tarjeta lo enseña como "✓ 2" y lanza su efecto cuando sube.
  const cantidadPorProducto = useMemo(() => {
    const mapa = {};
    for (const i of items) mapa[i.productId] = (mapa[i.productId] || 0) + i.cantidad;
    return mapa;
  }, [items]);

  const toastAnadido = avisoAnadido && (
    <div className="k-toast-anadido" key={avisoAnadido.clave} role="status">
      {avisoAnadido.producto.imagen ? (
        <img className="k-toast-anadido-foto" src={avisoAnadido.producto.imagen} alt="" />
      ) : null}
      <span className="k-toast-anadido-check">✓</span>
      <span>
        {avisoAnadido.cantidad > 1 ? `${avisoAnadido.cantidad} × ` : ""}
        <strong>{conIdioma(avisoAnadido.producto.nombre, avisoAnadido.producto.nombreEn, idioma)}</strong>{" "}
        {t(idioma, "anadidoAlPedido")}
      </span>
    </div>
  );

  // La categoría "Complementos" se ofrece una vez, justo al pulsar
  // "Enviar comanda" (a petición del cliente) — no se vuelve a mostrar en
  // este mismo pedido tras cerrarla, para no ser pesados si el cliente
  // toca "enviar" varias veces (ej. tras editar una nota).
  const categoriaComplementos = menu.find((cat) => cat.categoria === CATEGORIA_UPSELL);
  const yaTieneComplementos =
    !!categoriaComplementos && items.some((i) => categoriaComplementos.productos.some((p) => p.id === i.productId));

  const intentarFinalizar = () => {
    if (!upsellVisto && categoriaComplementos?.productos.length && !yaTieneComplementos) {
      setMostrarUpsell(true);
      return;
    }
    enviarComanda();
  };

  const cerrarUpsell = () => {
    setMostrarUpsell(false);
    setUpsellVisto(true);
    enviarComanda();
  };

  const enviarComanda = async () => {
    setError("");
    setEnviando(true);
    try {
      const order = await api.createOrder({
        mesa: TIPO_SERVICIO_LABEL[tipoServicio],
        local: sede,
        notasGenerales,
        items: items.map((i) => ({
          productId: i.productId,
          cantidad: i.cantidad,
          notas: i.notas,
          modificadores: i.modificadores,
        })),
      });
      setItems([]);
      setNotasGenerales("");
      navigate(`/pago/${order.id}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  };

  // Antes de cualquier otra cosa: este dispositivo necesita saber en qué
  // local está (ver client/src/sede.js) — sin eso, los pedidos no se
  // podrían separar entre Villarcayo y Medina de Pomar. Se pregunta una
  // sola vez por dispositivo (queda guardado en localStorage).
  if (!sede) {
    return (
      <SelectorSede
        onElegir={(elegida) => {
          guardarSede(elegida);
          setSede(elegida);
        }}
      />
    );
  }

  if (salvapantallas) {
    return <Salvapantallas onCerrar={() => setSalvapantallas(false)} textoToca="Toca para pedir · Tap to order" />;
  }

  // Pantalla de bienvenida: vídeo del asador + elegir idioma, antes de
  // cargar nada — a petición del cliente, elegir idioma aquí es lo que
  // lleva directo a la pantalla de empezar el pedido (no hace falta
  // esperar a que el menú termine de cargar para ver esto).
  if (paso === "bienvenida") {
    return (
      <div className="kiosco k-bienvenida">
        <video
          className="k-bienvenida-video"
          poster={POSTER_BIENVENIDA}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
        >
          <source src={VIDEO_BIENVENIDA_WEBM} type="video/webm" />
          <source src={VIDEO_BIENVENIDA_MP4} type="video/mp4" />
        </video>
        <div className="k-bienvenida-velo" />
        <div className="k-bienvenida-panel">
          <img
            src="/brand/svg/logo-horizontal-transparente.svg"
            alt="California — Kebab, Hamburguesería, Pizzería"
            className="k-bienvenida-logo"
          />
          <div>
            <p className="k-bienvenida-titulo">Elige tu idioma</p>
            <p className="k-bienvenida-subtitulo">Choose your language</p>
          </div>
          <div className="k-bienvenida-idiomas">
            <button type="button" className="k-idioma-boton k-idioma-boton--primario" onClick={() => elegirIdiomaInicial("es")}>
              <span>ESPAÑOL</span>
              <span className="k-idioma-codigo">ES</span>
            </button>
            <button type="button" className="k-idioma-boton" onClick={() => elegirIdiomaInicial("en")}>
              <span>ENGLISH</span>
              <span className="k-idioma-codigo">EN</span>
            </button>
          </div>
        </div>
        {/* Sustituye al "Acceso personal" de la barra superior, que en
            las pantallas de cliente ya no se muestra (ver App.jsx). */}
        <button type="button" className="k-acceso-personal" onClick={() => navigate("/login")}>
          Acceso personal
        </button>
      </div>
    );
  }

  if (cargando) {
    return (
      <div className="kiosco k-cargando">
        <p>{t(idioma, "cargandoMenu")}</p>
      </div>
    );
  }

  if (paso === "inicio") {
    return (
      <div className="kiosco k-inicio">
        <img src={FONDO_INICIO} alt="" className="k-inicio-fondo" aria-hidden="true" />
        <div className="k-inicio-velo" />
        <div className="k-inicio-top">
          <img src="/brand/svg/logo-monocromo-blanco.svg" alt="California" className="k-inicio-logo" />
          <SelectorIdioma idioma={idioma} onCambiar={cambiarIdioma} className="k-idiomas k-idiomas--grande" />
        </div>
        <div className="k-inicio-centro">
          <h1 className="k-inicio-titulo">{t(idioma, "dondeTeLoComes")}</h1>
          <div className="k-servicios">
            <button type="button" className="k-servicio" onClick={() => elegirTipoServicio("aqui")}>
              <img src={FOTO_COMER_AQUI} alt="" className="k-servicio-foto" />
              <div className="k-servicio-velo" />
              <div className="k-servicio-texto">
                <span className="k-servicio-titulo">{t(idioma, "comerAqui")}</span>
                <span className="k-servicio-sub">{t(idioma, "enElLocal")}</span>
              </div>
            </button>
            <button type="button" className="k-servicio" onClick={() => elegirTipoServicio("llevar")}>
              <img src={FOTO_PARA_LLEVAR} alt="" className="k-servicio-foto" />
              <div className="k-servicio-velo" />
              <div className="k-servicio-texto">
                <span className="k-servicio-titulo">{t(idioma, "paraLlevar")}</span>
                <span className="k-servicio-sub">{t(idioma, "paraLlevarSub")}</span>
              </div>
            </button>
          </div>
        </div>
        <div className="k-inicio-pie">
          <span className="k-cocina-abierta">
            <span className="k-punto-verde" />
            {t(idioma, "cocinaAbierta")}
          </span>
          {tiempoEsperaMinutos != null && (
            <span className="k-espera-pill">
              {t(idioma, "esperaEstimada")} ~{tiempoEsperaMinutos} min
            </span>
          )}
        </div>
      </div>
    );
  }

  const cabeceraProps = { idioma, tipoServicio, tiempoEsperaMinutos };

  const confirmarCancelarModal = confirmandoCancelar && (
    <div className="k-overlay" onClick={() => setConfirmandoCancelar(false)}>
      <div className="k-modal k-confirmar" onClick={(e) => e.stopPropagation()}>
        <h3 className="k-modal-titulo">{t(idioma, "confirmarCancelarTitulo")}</h3>
        <p className="k-modal-sub">{t(idioma, "confirmarCancelarTexto")}</p>
        <div className="k-confirmar-acciones">
          <button type="button" className="k-boton-principal" onClick={() => setConfirmandoCancelar(false)}>
            {t(idioma, "confirmarCancelarNo")}
          </button>
          <button type="button" className="k-boton-peligro" onClick={confirmarCancelar}>
            {t(idioma, "confirmarCancelarSi")}
          </button>
        </div>
      </div>
    </div>
  );

  const botonCancelar = (
    <button type="button" className="k-boton-borde" onClick={pedirConfirmacionCancelar}>
      {t(idioma, "cancelarPedido")}
    </button>
  );

  const unidadesEnCarrito = items.reduce((acc, i) => acc + i.cantidad, 0);

  if (paso === "categorias") {
    return (
      <div className="kiosco k-pantalla">
        {confirmarCancelarModal}
        {toastAnadido}
        <KioskCabecera {...cabeceraProps}>
          <SelectorIdioma idioma={idioma} onCambiar={cambiarIdioma} className="k-idiomas" />
          {botonCancelar}
        </KioskCabecera>

        <div className="k-categorias">
          {error && <p className="k-error">{error}</p>}
          <h2 className="k-titulo-pantalla">{t(idioma, "queTeApetece")}</h2>
          <div className="k-categorias-grid">
            {menu.map((cat) => (
              <button
                key={cat.categoria}
                type="button"
                className="k-categoria"
                onClick={() => elegirCategoria(cat.categoria)}
              >
                {cat.imagenUrl && <img src={cat.imagenUrl} alt="" loading="lazy" className="k-categoria-foto" />}
                <div className="k-categoria-velo" />
                <div className="k-categoria-texto">
                  <span className="k-categoria-nombre">{conIdioma(cat.categoria, cat.categoriaEn, idioma)}</span>
                  <span className="k-mono-etiqueta">
                    {cat.productos.length} {t(idioma, "productos")}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {items.length > 0 && (
          <div className="k-barra-pedido">
            <div className="k-barra-pedido-resumen">
              <span className="k-mono-etiqueta">
                {unidadesEnCarrito} {t(idioma, "productos")}
              </span>
              <span className="k-barra-pedido-total k-pop" key={total}>
                {formatEuros(total)}
              </span>
            </div>
            <button type="button" className="k-boton-principal k-boton-principal--grande" onClick={() => setPaso("menu")}>
              {t(idioma, "verMiPedido")}
            </button>
          </div>
        )}
      </div>
    );
  }

  // Pantalla completa, no overlay — reemplaza toda la vista mientras
  // dura (igual que "bienvenida"/"inicio"), no se apila encima del menú
  // como el modal de Personalizar.
  if (productoEnWizard) {
    return (
      <MenuWizard
        producto={productoEnWizard}
        idioma={idioma}
        onConfirmar={confirmarMenuWizard}
        onCancelar={() => setProductoEnWizard(null)}
      />
    );
  }

  return (
    <div className="kiosco k-pantalla">
      {confirmarCancelarModal}
      {toastAnadido}

      {mostrarUpsell && categoriaComplementos && (
        <UpsellComplementos
          productos={categoriaComplementos.productos}
          cantidadPorProducto={cantidadPorProducto}
          idioma={idioma}
          onAdd={onAddProducto}
          onFinalizar={cerrarUpsell}
        />
      )}

      {productoPersonalizando && (
        <Personalizar
          producto={productoPersonalizando}
          idioma={idioma}
          onConfirmar={confirmarPersonalizacion}
          onCancelar={() => setProductoPersonalizando(null)}
        />
      )}

      <KioskCabecera {...cabeceraProps}>
        <button type="button" className="k-boton-borde" onClick={() => setPaso("categorias")}>
          {t(idioma, "volverCategorias")}
        </button>
        {botonCancelar}
      </KioskCabecera>

      <div className="k-menu">
        <div className="k-menu-area">
          <div className="k-chips">
            {menu.map((cat) => (
              <button
                key={cat.categoria}
                type="button"
                className={`k-chip ${categoriaActiva === cat.categoria ? "activo" : ""}`}
                onClick={() => {
                  setCategoriaActiva(cat.categoria);
                  // En el móvil en vertical toda la pantalla se desliza:
                  // al cambiar de categoría se vuelve arriba para ver sus
                  // productos. En el kiosco .k-menu no se desliza (no-op).
                  const zona = document.querySelector(".k-menu");
                  if (zona && zona.scrollTop > 0) zona.scrollTop = 0;
                }}
              >
                {conIdioma(cat.categoria, cat.categoriaEn, idioma)}
              </button>
            ))}
          </div>

          {error && <p className="k-error">{error}</p>}

          <div className="k-productos">
            {menu
              .find((cat) => cat.categoria === categoriaActiva)
              ?.productos.map((producto) => (
                <MenuItemCard
                  key={producto.id}
                  producto={producto}
                  idioma={idioma}
                  onAdd={onAddProducto}
                  cantidadEnPedido={cantidadPorProducto[producto.id] || 0}
                />
              ))}
          </div>
        </div>

        <CartSidebar
          items={items}
          idioma={idioma}
          onIncrease={increase}
          onDecrease={decrease}
          onRemove={remove}
          onNotaChange={notaChange}
          notasGenerales={notasGenerales}
          setNotasGenerales={setNotasGenerales}
          subtotal={subtotal}
          iva={iva}
          total={total}
          onEnviar={intentarFinalizar}
          enviando={enviando}
        />
      </div>

      {/* Solo en el móvil en vertical (ver "Móvil" en styles.css): ahí el
          pedido queda debajo de los productos, así que esta barra fija
          enseña el total y lleva hasta él. En el kiosco no se muestra. */}
      {items.length > 0 && (
        <div className="k-barra-pedido k-barra-pedido--movil">
          <div className="k-barra-pedido-resumen">
            <span className="k-mono-etiqueta">
              {unidadesEnCarrito} {t(idioma, "productos")}
            </span>
            <span className="k-barra-pedido-total">{formatEuros(total)}</span>
          </div>
          <button
            type="button"
            className="k-boton-principal"
            onClick={() => document.querySelector(".k-carrito")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            {t(idioma, "verMiPedido")}
          </button>
        </div>
      )}
    </div>
  );
}
