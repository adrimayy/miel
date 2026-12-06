// English / Spanish. The page is written in English; when Spanish is chosen, every bit of English text
// (including text the page adds later) is swapped for its Spanish version below. Dates and times are
// rewritten too ("Tue, Dec 8, 7am–10am" → "mar 8 de dic, 7–10 a. m.").
const KEY = "miel-lang";

function pick() {
  // A link can carry the language (the Spanish confirmation email's "Ver tu pedido" does).
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "en" || q === "es") { try { localStorage.setItem(KEY, q); } catch (_) {} return q; }
  try { const s = localStorage.getItem(KEY); if (s === "en" || s === "es") return s; } catch (_) {}
  return /^es\b/i.test(navigator.language || "") ? "es" : "en";
}
const lang = pick();
export const getLang = () => lang;
export function setLang(l) { try { localStorage.setItem(KEY, l); } catch (_) {} location.reload(); }

/* ---------- Dates and times ---------- */
const WD = { Mon: "lun", Tue: "mar", Wed: "mié", Thu: "jue", Fri: "vie", Sat: "sáb", Sun: "dom" };
const WDL = { Monday: "lunes", Tuesday: "martes", Wednesday: "miércoles", Thursday: "jueves", Friday: "viernes", Saturday: "sábado", Sunday: "domingo" };
const MO = { Jan: "ene", Feb: "feb", Mar: "mar", Apr: "abr", May: "may", Jun: "jun", Jul: "jul", Aug: "ago", Sep: "sept", Oct: "oct", Nov: "nov", Dec: "dic" };
const T = "(\\d{1,2})(?::(\\d\\d))?(am|pm)";
function esTime(str) {
  return str.replace(new RegExp(T + "\\s*[–-]\\s*" + T, "g"), (_, h1, m1, a1, h2, m2, a2) => {
    const t = (h, m) => h + (m ? ":" + m : ""), mer = (a) => (a === "am" ? "a. m." : "p. m.");
    return a1 === a2 ? `${t(h1, m1)}–${t(h2, m2)} ${mer(a2)}` : `${t(h1, m1)} ${mer(a1)}–${t(h2, m2)} ${mer(a2)}`;
  }).replace(new RegExp("\\b" + T + "\\b", "g"), (_, h, m, a) => `${h}${m ? ":" + m : ""} ${a === "am" ? "a. m." : "p. m."}`);
}
/** Any English date/time pieces in a string, in Spanish (only when the page is in Spanish). */
export function esDates(str) { return lang === "es" ? spanishDates(str) : str; }
/** Same, always (e.g. a text to a Spanish-speaking customer from the English admin page). */
export function spanishDates(str) {
  if (!str) return str;
  return esTime(String(str)
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g, (_, w, m, d) => `${WD[w]} ${d} de ${MO[m]}`)
    .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) night \((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\)/g,
      (_, w, m, d) => `${WDL[w]} en la noche (${d} de ${MO[m]})`)
    .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) ([\d:apm]+) \((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\)/g,
      (_, w, t, m, d) => `${WDL[w]} ${t} (${d} de ${MO[m]})`));
}

/* ---------- Words ---------- */
const ES = {
  // header, home
  "All bread": "Panes", "Account": "Cuenta", "Your order": "Tu pedido", "Delivery time": "Hora de entrega", "Free delivery to your door. You can change this again at checkout.": "Entrega gratis a tu puerta. Puedes cambiarlo de nuevo al pagar.", "Close": "Cerrar", "Welcome back! Your details are filled in.": "¡Qué gusto verte de nuevo! Tus datos ya están llenos.", "Not you?": "¿No eres tú?", "Cleared. Enter your details below.": "Listo. Escribe tus datos abajo.", "Have a discount code?": "¿Tienes un código de descuento?", "Fills in from address": "Se llena con la dirección", "House number, street and town": "Número, calle y pueblo", "Privacy Policy": "Política de privacidad", "Privacy": "Privacidad", "Email, for confirmations": "Correo, para confirmaciones", "Apt / unit": "Apto / unidad", "(optional)": "(opcional)", "Enter your email.": "Escribe tu correo.", "Enter your password.": "Escribe tu contraseña.", "Choose a password (at least 6 characters).": "Elige una contraseña (mínimo 6 caracteres).", "Use at least 6 characters.": "Usa al menos 6 caracteres.", "Sorry, we only deliver in the Hamptons for now.": "Por ahora solo entregamos en los Hamptons.", "Add your street address.": "Agrega tu dirección.", "Saved ✓": "Guardado ✓", "Please add your 5-digit ZIP code.": "Agrega tu código postal de 5 dígitos.", "Upcoming": "Próximos", "Loading your details…": "Cargando tus datos…", "Free delivery to your door.": "Entrega gratis a tu puerta.", "Choose a time": "Elige un horario", "Miel": "Miel",
  "Sourdough · Free Hamptons delivery": "Masa madre · Entrega gratis en los Hamptons",
  "Bread, made slowly": "Pan, hecho con calma",
  "Why I bake": "Por qué hago pan",
  "Your emails and maps": "Tus correos y mapas", "Language of the emails to you": "Idioma de los correos que te llegan",
  "Customers always get emails and texts in their own language": "Los clientes siempre reciben correos y mensajes en su propio idioma",
  "Delivery routes open in": "Las rutas de entrega se abren en",
  "None of these times work?": "¿Ningún horario te sirve?", "Ask for another day or time": "Pide otro día u horario", "None of these work?": "¿Ninguno te sirve?",
  "For example, Wednesday after 5pm": "Por ejemplo, miércoles después de las 5 p. m.",
  "We'll text or email you to arrange it. Nothing is charged until then. We use your name, phone, email and address from this page.":
    "Te escribiremos por mensaje o correo para arreglarlo. No se cobra nada hasta entonces. Usamos tu nombre, teléfono, correo y dirección de esta página.",
  "Tell us what day and time would work.": "Dinos qué día y hora te funcionan.", "Add your name so we know who's asking.": "Agrega tu nombre para saber quién pide.",
  "Add a phone number or email so we can reply.": "Agrega un teléfono o correo para poder responderte.", "Add your address so we know where to deliver.": "Agrega tu dirección para saber dónde entregar.",
  "Sent ✓ We'll text or email you soon to arrange it.": "Enviado ✓ Pronto te escribiremos para arreglarlo.", "Sending…": "Enviando…",
  "Deliver this every week": "Entregar esto cada semana",
  "Same breads and time each week. We email you on Thursday so you can skip, and charge your card Saturday night. Pause or cancel anytime.":
    "Los mismos panes y horario cada semana. Te escribimos el jueves para que puedas saltarte esa semana, y cobramos tu tarjeta el sábado en la noche. Pausa o cancela cuando quieras.",
  "Email me a reminder on Fridays to order": "Mándame un recordatorio los viernes para pedir",
  "Change time": "Cambiar horario", "Cancel order": "Cancelar pedido", "Manage your weekly order": "Administrar tu pedido semanal",
  "Delivery time changed ✓": "Horario cambiado ✓", "Tap again to cancel": "Toca otra vez para cancelar", "Cancelled.": "Cancelado.", "Saving…": "Guardando…",
  "Weekly order": "Pedido semanal", "Weekly order cancelled": "Pedido semanal cancelado", "Weekly order paused": "Pedido semanal en pausa", "Your weekly bread": "Tu pan semanal",
  "Each week": "Cada semana", "Pause": "Pausar", "Resume": "Reanudar", "Cancel weekly order": "Cancelar pedido semanal",
  "Tap again to cancel your weekly order": "Toca otra vez para cancelar tu pedido semanal",
  "To change your breads, cancel this one and tick \"Deliver this every week\" on your next order.": "Para cambiar tus panes, cancela este y marca \"Entregar esto cada semana\" en tu próximo pedido.",
  "Loading your weekly order…": "Cargando tu pedido semanal…", "Undo skip": "Deshacer", "Skip this week": "Saltar esta semana",
  "Nothing will be ordered or charged until you resume.": "No se pedirá ni se cobrará nada hasta que lo reanudes.",
  "Nothing more will be ordered or charged.": "Ya no se pedirá ni se cobrará nada.", "Order bread": "Pedir pan",
  "We email you every Thursday before we charge, so you can skip that week.": "Te escribimos cada jueves antes de cobrar, para que puedas saltarte esa semana.",
  "Not on the menu right now": "No está en el menú por ahora", "Resumed ✓": "Reanudado ✓",
  "Paused. Nothing will be charged until you resume.": "En pausa. No se cobrará nada hasta que lo reanudes.",
  "Skipped ✓ Nothing will be charged this week.": "Listo ✓ Esta semana no se cobrará nada.", "This week is back on ✓": "Esta semana vuelve a estar ✓",
  "Your weekly order is cancelled.": "Tu pedido semanal quedó cancelado.",
  "Your card was declined last time. To keep this going with another card, start a new weekly order at checkout and cancel this one.":
    "Tu tarjeta fue rechazada la última vez. Para seguir con otra tarjeta, empieza un nuevo pedido semanal al pagar y cancela este.",
  "View or change that order": "Ver o cambiar ese pedido", "No delivery on": "Sin entrega el", ". Next one:": ". La siguiente:", "This week's bread is ordered for": "El pan de esta semana está pedido para el",
  "Skipping": "Te saltas el", ". Nothing will be charged.": ". No se cobrará nada.", "Next delivery": "Próxima entrega",
  "Open this page from the link in one of your weekly order emails.": "Abre esta página desde el enlace de uno de tus correos del pedido semanal.",
  "Emails": "Correos", "Friday reminders": "Recordatorios del viernes",
  "You'll get one email on Fridays when you haven't ordered for that Tuesday yet.": "Recibirás un correo los viernes cuando todavía no hayas pedido para ese martes.",
  "You won't get Friday reminders anymore.": "Ya no recibirás recordatorios los viernes.", "Turn off Friday reminders": "Desactivar los recordatorios",
  "Turn them back on": "Volver a activarlos", "Updating…": "Actualizando…",
  "Open this page from the link at the bottom of a reminder email.": "Abre esta página desde el enlace al final de un correo de recordatorio.",
  "Weekly customers": "Clientes semanales",
  "Refunds": "Reembolsos", "Cancellations & refunds": "Cancelaciones y reembolsos",
  "Sourdough": "Masa madre", "Free Hamptons delivery": "Entrega gratis en los Hamptons",
  "Comes whole or sliced (you choose at checkout), in a paper bag with a little window.": "Se entrega entero o rebanado (lo eliges al pagar), en una bolsa de papel con ventanita.",
  "Allergens: made in a home kitchen that also uses milk, eggs, peanuts, soy and sesame.": "Alérgenos: hecho en una cocina casera donde también se usan leche, huevo, cacahuate, soya y ajonjolí.",
  "Slice my bread": "Rebanar mi pan", "(otherwise it comes whole)": "(si no, va entero)",
  "I started baking bread because I wanted to leave processed bread behind and take better care of how my family eats. I found that we can enjoy bread that's more natural and wholesome. Now I want to share it with you, because eating bread can make us feel good too.":
    "Empecé a hacer pan porque quería dejar el pan procesado y cuidar la alimentación de mi familia. Descubrí que podemos disfrutar de un pan más natural y saludable. Hoy quiero compartirlo contigo, porque comer pan también puede hacernos sentir bien.",
  "Lucy, the baker behind Miel": "Lucy, la panadera detrás de Miel",
  "Every loaf ferments for 12 to 22 hours.": "Cada pan fermenta de 12 a 22 horas.",
  "If no one's home, we'll leave it at your door. If we have to come back another time, redelivery is $5.":
    "Si no hay nadie en casa, lo dejamos en tu puerta. Si tenemos que regresar otro día, la nueva entrega cuesta $5.",
  "Naturally leavened loaves, made over Sunday and Monday, and brought to your door on Tuesday.":
    "Panes de fermentación natural, hechos entre domingo y lunes, y llevados a tu puerta el martes.",
  "Our breads": "Nuestros panes", "Loading…": "Cargando…", "Order now": "Ordenar ahora",
  "No times open": "No hay horarios disponibles", "Tuesday delivery · Order by Saturday night": "Entrega el martes · Pide antes del sábado en la noche",
  "Same as last time?": "¿Lo mismo que la última vez?", "Order again": "Pedir de nuevo", "1 bread": "1 pan",
  "Nothing on the menu right now.": "No hay panes en el menú por ahora.",
  // product
  "Naturally leavened": "Fermentación natural", "Change": "Cambiar", "Day": "Día", "Time": "Hora",
  "No delivery times are open right now.": "No hay horarios de entrega disponibles ahora.", "Ask for another time": "Pide otro horario",
  "Add to order": "Agregar al pedido", "Mix any breads in one order": "Combina panes en un solo pedido",
  "Free delivery · No fees": "Entrega gratis · Sin cargos", "· Free delivery": "· Entrega gratis", "Ingredients": "Ingredientes", "Size": "Tamaño", "Keeps": "Se conserva",
  "One fewer": "Uno menos", "One more": "Uno más", "Close": "Cerrar", "Previous": "Anterior", "Next": "Siguiente", "Photos": "Fotos",
  "Play video": "Reproducir video", "Video": "Video",
  // checkout
  "Checkout": "Finalizar pedido", "Contact": "Contacto", "Name": "Nombre", "Phone, for delivery day": "Teléfono, para el día de entrega",
  "Email, for your confirmation": "Correo, para tu confirmación", "Save these details to my account": "Guardar estos datos en mi cuenta",
  "Remember my details on this device for next time": "Recordar mis datos en este dispositivo para la próxima vez",
  "Delivery · Hamptons only": "Entrega · Solo en los Hamptons",
  "We deliver on Tuesday, 7–10am or 5–9pm. Orders close Saturday night, since the bread is made over Sunday and Monday.":
    "Entregamos el martes, de 7 a 10 a. m. o de 5 a 9 p. m. Los pedidos cierran el sábado en la noche, porque el pan se hace entre domingo y lunes.",
  "Street address": "Dirección", "House number and street": "Número y calle", "Apt / unit": "Apto / unidad", "(optional)": "(opcional)",
  "ZIP code": "Código postal", "+ Add delivery notes (gate code, where to leave it)": "+ Agregar notas de entrega (código del portón, dónde dejarlo)",
  "Delivery notes": "Notas de entrega", "(gate code, where to leave it)": "(código del portón, dónde dejarlo)",
  "Delivery time": "Horario de entrega", "None of these times work": "Ninguno de estos horarios me funciona",
  "What day and time would work?": "¿Qué día y hora te funcionan?",
  "We'll use your name, ZIP, phone and email from this page to get back to you.": "Usaremos tu nombre, código postal, teléfono y correo de esta página para responderte.",
  "Send request": "Enviar solicitud", "Sending…": "Enviando…", "Sent! We'll get back to you about that time.": "¡Enviado! Te responderemos sobre ese horario.",
  "Breads": "Panes", "Your order is empty.": "Tu pedido está vacío.", "Choose your bread": "Elige tu pan", "+ Add another bread": "+ Agregar otro pan",
  "Remove": "Quitar", "Express checkout · delivers": "Pago rápido · entrega", "(change below)": "(cámbialo abajo)", "(you can change it while paying)": "(puedes cambiarlo al pagar)", "or enter your details": "o escribe tus datos",
  "Total": "Total", "Discount code": "Código de descuento", "Apply": "Aplicar", "Checking code…": "Revisando el código…",
  "Payment": "Pago", "Loading the card form…": "Cargando el formulario de tarjeta…", "Pay": "Pagar",
  "No account needed · Secure payment by Stripe": "Sin cuenta · Pago seguro con Stripe",
  "No account needed.": "No necesitas cuenta.", "Sign in": "Inicia sesión", "to use saved details.": "para usar tus datos guardados.",
  "Welcome back! Your details are filled in. Check them and pay.": "¡Qué gusto verte de nuevo! Tus datos ya están llenos. Revísalos y paga.",
  "We deliver there.": "Entregamos ahí.", "Sorry, Hamptons only for now.": "Lo sentimos, por ahora solo en los Hamptons.",
  "Checking address…": "Revisando la dirección…", "Add your 5-digit ZIP code.": "Agrega tu código postal de 5 dígitos.",
  "Add your street address with the house number.": "Agrega tu dirección con el número de casa.",
  "Please enter your name.": "Escribe tu nombre.", "Enter a 10-digit US number, like (631) 555-0100.": "Escribe un número de 10 dígitos, como (631) 555-0100.",
  "We'll use this to reach you on delivery day.": "Lo usaremos para contactarte el día de la entrega.",
  "We send your confirmation here.": "Aquí te mandamos la confirmación.", "That email doesn't look right.": "Ese correo no parece correcto.",
  "Did you mean": "¿Quisiste decir", "Please check the highlighted details above.": "Revisa los datos marcados arriba.",
  "Pick a delivery time first.": "Primero elige un horario de entrega.",
  "Pick a delivery time, or use \"None of these times work\".": "Elige un horario de entrega, o usa \"Ninguno de estos horarios me funciona\".",
  "The card form is still loading. Try again in a second.": "El formulario de tarjeta todavía está cargando. Intenta en un segundo.",
  "Checking your details…": "Revisando tus datos…", "Holding your delivery time…": "Apartando tu horario de entrega…",
  "Processing payment…": "Procesando el pago…", "Placing your order…": "Haciendo tu pedido…",
  "Paid! Loading your confirmation…": "¡Pagado! Cargando tu confirmación…",
  "This usually takes a few seconds. Please keep this page open.": "Normalmente tarda unos segundos. Por favor no cierres esta página.",
  "Payment didn't go through.": "El pago no se completó.", "Payment didn't go through. No money was taken.": "El pago no se completó. No se cobró nada.",
  "We couldn't reach the bakery. Check your connection and try again.": "No pudimos conectar con la panadería. Revisa tu conexión e intenta de nuevo.",
  "The bakery's server is taking too long. Please try again.": "El servidor de la panadería está tardando. Intenta de nuevo.",
  "The card form didn't load. Check your connection and refresh.": "El formulario de tarjeta no cargó. Revisa tu conexión y recarga la página.",
  // messages from the backend
  "Please add your email so we can send your confirmation.": "Agrega tu correo para mandarte la confirmación.",
  "Please add your name.": "Escribe tu nombre.", "Please add your street address.": "Agrega tu dirección.",
  "Please include the house number.": "Incluye el número de casa.",
  "We couldn't find that address. Check the house number and street name.": "No encontramos esa dirección. Revisa el número y el nombre de la calle.",
  "Sorry, we only deliver in the Hamptons right now.": "Lo sentimos, por ahora solo entregamos en los Hamptons.",
  "Please enter a 10-digit US phone number.": "Escribe un teléfono de EE. UU. de 10 dígitos.",
  "That email address looks wrong.": "Ese correo parece incorrecto.",
  "That delivery time just filled up. Please pick another.": "Ese horario de entrega se acaba de llenar. Elige otro.",
  "One of those breads is no longer available.": "Uno de esos panes ya no está disponible.",
  "Each bread needs a quantity of at least 1.": "Cada pan necesita una cantidad de al menos 1.",
  "That discount code is not valid.": "Ese código de descuento no es válido.", "That discount code has been used up.": "Ese código de descuento ya se usó por completo.",
  "Your card was declined.": "Tu tarjeta fue rechazada.",
  // confirmation
  "Confirming your order…": "Confirmando tu pedido…", "Confirming with the bakery. This takes a few seconds.": "Confirmando con la panadería. Tarda unos segundos.",
  "Back to the breads": "Volver a los panes", "Order confirmed": "Pedido confirmado", "Payment still processing": "El pago todavía se está procesando",
  "Your bank is still confirming the payment. Refresh this page in a minute.": "Tu banco todavía está confirmando el pago. Recarga esta página en un minuto.",
  "No money was taken.": "No se cobró nada.", "Try again": "Intenta de nuevo", "We couldn't find that order": "No encontramos ese pedido",
  "✓ All set. Thank you!": "✓ Todo listo. ¡Gracias!",
  "A confirmation email is on its way, and we'll email you a reminder the evening before.":
    "Tu correo de confirmación va en camino, y te mandaremos un recordatorio la noche anterior.",
  "Your payment went through. If this page doesn't update, your confirmation email will still arrive.":
    "Tu pago se completó. Si esta página no se actualiza, igual te llegará la confirmación por correo.",
  "or email": "o escribe a",
  // account
  "An account is optional: you can always check out as a guest.": "La cuenta es opcional: siempre puedes pedir como invitado.",
  "Continue with Google": "Continuar con Google", "Or use your email": "O usa tu correo", "Email": "Correo",
  "Email me a sign-in link": "Mándame un enlace para entrar", "(no password needed)": "(sin contraseña)", "Finish signing in": "Terminar de entrar",
  "Password": "Contraseña", "Create account": "Crear cuenta", "Forgot password": "Olvidé mi contraseña", "Sign out": "Cerrar sesión",
  "Signed in as": "Sesión iniciada como", "Saved delivery details": "Datos de entrega guardados", "Phone": "Teléfono", "Save": "Guardar",
  "Saving…": "Guardando…", "Saved.": "Guardado.", "Your orders": "Tus pedidos", "No orders yet.": "Todavía no hay pedidos.",
  "Enter your email first.": "Primero escribe tu correo.", "If that email has an account, a reset link is on its way.": "Si ese correo tiene cuenta, te enviamos un enlace para cambiar la contraseña.",
  "Enter the email you used, then tap Finish signing in.": "Escribe el correo que usaste y toca Terminar de entrar.",
  "Ordered without an account?": "¿Pediste sin cuenta?", "Find your order": "Busca tu pedido", "with its number.": "con su número.",
  // viewing an order
  "Find my order": "Buscar mi pedido", "Your order · Miel": "Tu pedido · Miel",
  "Your order number is in your confirmation email (for example, #7A7FB11E).": "Tu número de pedido está en tu correo de confirmación (por ejemplo, #7A7FB11E).",
  "Order number": "Número de pedido", "Email or phone you ordered with": "Correo o teléfono con el que pediste",
  "Show my order": "Ver mi pedido", "Looking…": "Buscando…", "Loading your order…": "Cargando tu pedido…",
  "Add your order number.": "Escribe tu número de pedido.", "Add the email or phone you ordered with.": "Escribe el correo o teléfono con el que pediste.",
  "We couldn't find an order with that number and email or phone. Check your confirmation email.": "No encontramos un pedido con ese número y correo o teléfono. Revisa tu correo de confirmación.",
  "Too many tries. Please wait a few minutes, or text us.": "Demasiados intentos. Espera unos minutos o escríbenos.",
  "That link didn't work. Enter your order number and email or phone instead.": "Ese enlace no funcionó. Escribe tu número de pedido y tu correo o teléfono.",
  "Delivered. Enjoy!": "Entregado. ¡Buen provecho!", "Thank you.": "Gracias.", "This order was refunded.": "Este pedido fue reembolsado.",
  "This order was cancelled.": "Este pedido fue cancelado.", "View this order": "Ver este pedido", "Total refunded": "Total reembolsado",
  "Copy link to this order": "Copiar el enlace de este pedido", "Link copied": "Enlace copiado", "Share this order": "Compartir este pedido", "View or share this order": "Ver o compartir este pedido",
  "View": "Ver", "Opening maps…": "Abriendo mapas…", "No address given": "No hay dirección",
  "If nothing opened:": "Si no se abrió nada:", "Miel · East Hampton, NY": "Miel · East Hampton, NY", "Discount": "Descuento", "If you paid, your confirmation email has a link to your order.": "Si pagaste, tu correo de confirmación tiene un enlace a tu pedido.",
  "Tell us what day and time would work.": "Dinos qué día y hora te funcionan.", "Add a phone number or email so we can reply.": "Agrega un teléfono o correo para responderte.",
  "Order not found.": "No encontramos ese pedido.", "Card payments must be at least $0.50.": "Los pagos con tarjeta deben ser de al menos $0.50.",
  "Too many breads in one order.": "Demasiados panes en un pedido.", "Please sign in first.": "Primero inicia sesión.",
  "Your sign-in expired. Please sign in again.": "Tu sesión venció. Inicia sesión de nuevo.", "This page is for admins only.": "Esta página es solo para administradores.",
  "A product needs a name.": "El pan necesita un nombre.", "Price must be a number.": "El precio debe ser un número.", "Amount looks wrong.": "La cantidad no parece correcta.",
  "Capacity must be a number.": "La capacidad debe ser un número.", "Codes use letters and numbers only.": "Los códigos solo llevan letras y números.",
  "End time must be after start time.": "La hora final debe ser después de la inicial.", "Max uses must be blank or a number.": "Usos máximos debe estar en blanco o ser un número.",
  "Only delivered orders can be moved back.": "Solo los pedidos entregados se pueden regresar.", "Only paid orders can be marked delivered.": "Solo los pedidos pagados se pueden marcar como entregados.",
  "Only paid orders can be refunded.": "Solo los pedidos pagados se pueden reembolsar.", "This order was free, so there is nothing to refund.": "Este pedido fue gratis, así que no hay nada que reembolsar.",
  "This time has orders. Turn it off instead to stop new bookings.": "Este horario tiene pedidos. Mejor apágalo para no recibir más.",
  "Date must look like 2026-12-05.": "La fecha debe verse como 2026-12-05.", "Times must look like 09:00.": "Las horas deben verse como 09:00.", "Directions": "Cómo llegar", "On the map": "En el mapa", "Open in Apple Maps": "Abrir en Apple Maps",
  "Open in Maps": "Abrir en Mapas", "Open in Google Maps": "Abrir en Google Maps", "Google Maps": "Google Maps",
  "If your maps app didn't open, tap a button.": "Si no se abrió tu app de mapas, toca un botón.", "No address in this link": "Este enlace no tiene dirección",
  "Opening Messages…": "Abriendo Mensajes…", "Your text is ready": "Tu mensaje está listo", "Text Miel": "Escribir a Miel",
  "Open in Messages": "Abrir en Mensajes", "Copy text": "Copiar texto", "Copied": "Copiado",
  "If Messages didn't open, tap the button.": "Si no se abrió Mensajes, toca el botón.", "No phone number in this link": "Este enlace no tiene número",
  "Text · Miel": "Mensaje · Miel", "Opening maps · Miel": "Abriendo mapas · Miel", "Miel · Sourdough delivered in the Hamptons": "Miel · Masa madre a domicilio en los Hamptons", "Sourdough bread · Miel": "Pan de masa madre · Miel",
  "Free delivery in the Hamptons.": "Entrega gratis en los Hamptons.",
  "Order bread · Miel": "Pedir pan · Miel", "Your Miel order": "Tu pedido de Miel", "Page not found · Miel": "Página no encontrada · Miel",
  "This page isn't here.": "Esta página no existe.", "The link may be old or mistyped.": "Puede que el enlace sea viejo o tenga un error.",
  "See our breads": "Ver nuestros panes", "Miel · Sourdough bread": "Miel · Pan de masa madre", "Delivery": "Entrega", "Free": "Gratis", "Total paid": "Total pagado",
  // admin
  "Admin · Miel": "Administración · Miel", "View site": "Ver el sitio", "Orders": "Pedidos", "Menu": "Menú", "Times": "Horarios", "Codes": "Códigos",
  "Settings": "Ajustes", "To deliver": "Por entregar", "Delivered": "Entregado", "Delivered on": "Entregado el", "All": "Todos",
  "Search name, phone, address, #": "Buscar nombre, teléfono, dirección, #", "wants": "quiere", "Done": "Listo",
  "Text": "Mensaje", "Call": "Llamar", "Directions": "Cómo llegar", "Route": "Ruta", "Text reminder": "Recordatorio",
  "On my way": "Voy en camino", "Mark delivered": "Marcar entregado", "Details": "Detalles", "Order": "Pedido", "Placed": "Hecho el",
  "Confirmation": "Confirmación", "Emailed": "Enviada por correo", "Not sent yet": "Aún no enviada", "Cancel order": "Cancelar pedido",
  "Refund": "Reembolsar", "Not delivered yet": "Aún no entregado", "Paid": "Pagado", "Unpaid": "Sin pagar", "Cancelled": "Cancelado",
  "Refunded": "Reembolsado", "Expired": "Vencido", "Past": "Pasado", "guest": "invitado", "buyer": "con cuenta", "admin": "admin",
  "Nothing to deliver right now.": "No hay nada por entregar.", "No orders match.": "Ningún pedido coincide.",
  "Changes show on the site within about a minute. Turn off \"On menu\" to hide a bread without deleting it.":
    "Los cambios salen en el sitio en más o menos un minuto. Apaga \"En el menú\" para ocultar un pan sin borrarlo.",
  "On menu": "En el menú", "Edit details": "Editar", "+ Add a bread": "+ Agregar un pan", "Price ($)": "Precio ($)", "Description": "Descripción",
  "Name in Spanish": "Nombre en español", "Description in Spanish": "Descripción en español", "Photos": "Fotos",
  "img/a.jpg|img/b.jpg — the first is the cover": "img/a.jpg|img/b.jpg — la primera es la portada", "Position on the menu": "Posición en el menú",
  "Cancel": "Cancelar", "Delete": "Borrar", "Add bread": "Agregar pan", "Add time": "Agregar horario", "Add code": "Agregar código",
  "Weekly times are added automatically from Settings → Weekly delivery times. Here you can change how many orders fit, turn a time off, or add a one-off time.":
    "Los horarios semanales se agregan solos desde Ajustes → Horarios de entrega semanales. Aquí puedes cambiar cuántos pedidos caben, apagar un horario o agregar uno especial.",
  "Open": "Abierto", "Change": "Cambiar", "+ Add a one-off time": "+ Agregar un horario especial", "Date": "Fecha", "Orders that fit": "Pedidos que caben",
  "From": "Desde", "To": "Hasta", "No upcoming delivery times.": "No hay horarios próximos.",
  "Customers type these at checkout. Percent: 10 = 10% off. Dollars: 2.50 = $2.50 off.": "Los clientes los escriben al pagar. Porcentaje: 10 = 10% de descuento. Dólares: 2.50 = $2.50 de descuento.",
  "Active": "Activo", "Edit": "Editar", "+ Add a code": "+ Agregar un código", "Code": "Código", "Type": "Tipo", "Percent off": "Porcentaje",
  "Dollars off": "Dólares", "Amount": "Cantidad", "Max uses": "Usos máximos", "Blank = unlimited": "En blanco = sin límite",
  "Each change saves when you leave the box.": "Cada cambio se guarda al salir de la casilla.", "Your shop": "Tu tienda",
  "Business name": "Nombre del negocio", "Delivery line on the site": "Línea de entrega en el sitio", "Weekly delivery times": "Horarios de entrega semanales",
  "Day HH:MM-HH:MM, separated by commas. Example: Tuesday 07:00-10:00, Tuesday 17:00-21:00": "Día HH:MM-HH:MM en inglés, separados por comas. Ejemplo: Tuesday 07:00-10:00, Tuesday 17:00-21:00",
  "Orders per delivery time": "Pedidos por horario", "Orders close on": "Los pedidos cierran el", "…at": "…a las",
  "Weeks open for ordering": "Semanas abiertas para pedir", "Earliest delivery (days ahead)": "Entrega más pronto (días antes)",
  "Delivery day picked by default": "Día de entrega elegido por defecto", "Most loaves per order": "Máximo de panes por pedido",
  "ZIP codes you deliver to": "Códigos postales donde entregas", "Separated by commas": "Separados por comas",
  "How customers reach you": "Cómo te contactan los clientes", "Your name (in texts and emails)": "Tu nombre (en mensajes y correos)",
  "Phone customers see": "Teléfono que ven los clientes", "Email customers see (optional)": "Correo que ven los clientes (opcional)",
  "Where email replies go": "A dónde llegan las respuestas", "Blank = the first admin email": "En blanco = el primer correo de admin",
  "Emails come from": "Los correos salen de", "Advanced": "Avanzado", "Hour for the nightly emails (0–23)": "Hora de los correos de la noche (0–23)",
  "Automatic texts (needs the Mac relay)": "Mensajes automáticos (necesita la Mac)", "Saved": "Guardado", "Turned on": "Encendido", "Turned off": "Apagado",
  "Setting saved": "Ajuste guardado", "Moved back to To deliver": "Regresó a Por entregar", "Order cancelled": "Pedido cancelado",
  "Deleted": "Borrado", "Bread added": "Pan agregado", "Time added": "Horario agregado", "Code added": "Código agregado", "Marked done": "Marcado como listo",
  "Please": "Por favor", "sign in": "inicia sesión", "with an admin account.": "con una cuenta de administrador.",
  "+ New order paid with Zelle": "+ Nuevo pedido pagado por Zelle", "New order paid with Zelle": "Nuevo pedido pagado por Zelle",
  "Make order": "Crear pedido", "Create order": "Crear pedido", "Address": "Dirección", "ZIP": "Código postal",
  "We email them the confirmation, the reminder and a link to change or cancel.": "Le mandamos por correo la confirmación, el recordatorio y un enlace para cambiar o cancelar.",
  "Their language": "Su idioma", "Breads": "Panes", "Received by Zelle ($)": "Recibido por Zelle ($)", "Notes": "Notas",
  "Add at least one bread.": "Agrega al menos un pan.", "Order created": "Pedido creado", "Order created · we emailed them": "Pedido creado · le mandamos un correo",
  "Paid with Zelle": "Pagado con Zelle",
  "One moment…": "Un momento…", "New password": "Nueva contraseña", "Save new password": "Guardar la nueva contraseña", "Go to your account": "Ir a tu cuenta", "Go to sign in": "Ir a iniciar sesión",
  "It has expired or was already used. Ask for a new one from the sign-in page.": "Ya venció o ya se usó. Pide uno nuevo desde la página para iniciar sesión.",
  "Your email is confirmed": "Tu correo está confirmado", "Thank you. Orders you placed with this email will show in your account.": "Gracias. Los pedidos que hayas hecho con este correo aparecerán en tu cuenta.",
  "Choose a new password": "Elige una nueva contraseña", "Use at least 6 characters.": "Usa al menos 6 caracteres.",
  "Your password is changed": "Tu contraseña cambió", "You can sign in with it now.": "Ya puedes iniciar sesión con ella.",
  "Your email was changed back": "Tu correo volvió al anterior", "Your account · Miel": "Tu cuenta · Miel", "Save this card for next time": "Guardar esta tarjeta para la próxima vez", "Confirm your email": "Confirma tu correo", "We sent a link to": "Te mandamos un enlace a",
  ". Tap it to confirm this email is yours. Then any orders you placed with it before will show here too.": ". Tócalo para confirmar que este correo es tuyo. Después, los pedidos que hayas hecho antes con él también aparecerán aquí.",
  "I've confirmed it": "Ya lo confirmé", "Send the link again": "Mandar el enlace otra vez", "Sent. Check your inbox (and spam).": "Enviado. Revisa tu correo (y el spam).",
  "Not confirmed yet. Open the link in the email we sent, then come back.": "Aún no está confirmado. Abre el enlace del correo que te mandamos y regresa.", "This link didn't work": "Este enlace no funcionó", "Admin": "Administración", "Quantity": "Cantidad",
  "Miel on Instagram, @miel.bbs": "Miel en Instagram, @miel.bbs",
  "Each week's order is placed and charged automatically a few hours before orders close, then shows up below like any other order.":
    "El pedido de cada semana se hace y se cobra solo unas horas antes de que cierren los pedidos, y luego aparece abajo como cualquier otro.",
  "This order repeats every week.": "Este pedido se repite cada semana.",
  "We email you before each one so you can skip that week. Your confirmation email has the link to skip, pause or cancel.":
    "Te escribimos antes de cada uno para que puedas saltarte esa semana. Tu correo de confirmación tiene el enlace para saltar, pausar o cancelar.",
  "We couldn't set up the weekly order just now. Try again, or untick \"Deliver this every week\" to order just this once.":
    "No pudimos configurar el pedido semanal en este momento. Intenta de nuevo, o desmarca \"Entregar esto cada semana\" para pedir solo esta vez.", "Tip, thank you!": "Propina, ¡gracias!",
  "Refunded · we emailed them": "Reembolsado · le mandamos un correo", "Order cancelled · we emailed them": "Pedido cancelado · le mandamos un correo", "Tap again to cancel": "Toca otra vez para cancelar",
  "Monday": "lunes", "Tuesday": "martes", "Wednesday": "miércoles", "Thursday": "jueves", "Friday": "viernes", "Saturday": "sábado", "Sunday": "domingo",
};
// Bread names learned from the menu (English → Spanish), so "2 × Country Loaf" becomes "2 × Pan de Campo".
const TERMS = {};
export function addTerms(map) { Object.assign(TERMS, map); }
const RULES = [
  [/^To (\(\d{3}\) \d{3}-\d{4})$/, (m) => `Para ${m[1]}`],
  [/^Up to (\d+) loaves per delivery\. Please remove (\d+)\.$/, (m) => `Hasta ${m[1]} panes por entrega. Quita ${m[2]}.`],
  [/^Up to (\d+) loaves per delivery\. You can add (\d+) more\.$/, (m) => `Hasta ${m[1]} panes por entrega. Puedes agregar ${m[2]} más.`],
  [/^Up to (\d+) loaves per delivery\. Your order is full\.$/, (m) => `Hasta ${m[1]} panes por entrega. Tu pedido está lleno.`],
  [/^Cancel (.+)'s order\? This frees the delivery time but does NOT refund the money\. Use Refund for that\.$/, (m) => `¿Cancelar el pedido de ${m[1]}? Esto libera el horario pero NO devuelve el dinero. Para eso usa Reembolsar.`],
  [/^Refund (\S+) to (.+)\? The full amount goes back to their card\.$/, (m) => `¿Reembolsar ${m[1]} a ${m[2]}? El total regresa a su tarjeta.`],
  [/^Delete this (bread|time|code)\? This can't be undone\.$/, (m) => `¿Borrar este ${{ bread: "pan", time: "horario", code: "código" }[m[1]]}? No se puede deshacer.`],
  [/^Wants another time · (\d+)$/, (m) => `Quiere otro horario · ${m[1]}`],
  [/^(\d+) orders? · (\d+) loa(?:f|ves)$/, (m) => `${m[1]} ${m[1] === "1" ? "pedido" : "pedidos"} · ${m[2]} ${m[2] === "1" ? "pan" : "panes"}`],
  [/^(\d+) of (\d+) booked( · full)?$/, (m) => `${m[1]} de ${m[2]} reservados${m[3] ? " · lleno" : ""}`],
  [/^(\$?[\d.]+%?) off · used (\d+)(?: of (\d+))? times$/, (m) => `${m[1]} de descuento · usado ${m[2]}${m[3] ? " de " + m[3] : ""} veces`],
  [/^(.+)'s order marked delivered( · we emailed them)?$/, (m) => `Pedido de ${m[1]} marcado como entregado${m[2] ? " · le enviamos un correo" : ""}`],
  [/^Orders(?: (\d+))?$/, (m) => `Pedidos${m[1] ? " " + m[1] : ""}`],
  [/^Order #(\w+) · (Confirmed|Delivered|Cancelled|Refunded)$/, (m) => `Pedido #${m[1]} · ${{ Confirmed: "Confirmado", Delivered: "Entregado", Cancelled: "Cancelado", Refunded: "Reembolsado" }[m[2]]}`],
  [/^(.+) · Miel · Sourdough delivered in the Hamptons$/, (m) => `${m[1]} · Miel · Masa madre a domicilio en los Hamptons`],
  [/^For (\S+@\S+)\.$/, (m) => `Para ${m[1]}.`],
  [/^Your account uses (.+) again\. If you didn't ask for the change, reset your password too\.$/, (m) => `Tu cuenta vuelve a usar ${m[1]}. Si no pediste el cambio, cambia también tu contraseña.`],
  [/^Order #(\w+) · Miel$/, (m) => `Pedido #${m[1]} · Miel`],
  [/^Thank you, (.+)\.$/, (m) => `Gracias, ${m[1]}.`],
  [/^Was for (.+)$/, (m) => `Era para el ${esDates(m[1])}`],
  [/^Qty (\d+)( · (\$[\d.]+) each)?$/, (m) => `Cant. ${m[1]}${m[2] ? ` · ${m[3]} c/u` : ""}`],
  [/^Note: (.*)$/, (m) => `Nota: ${m[1]}`],
  [/^Discount \((.+)\)$/, (m) => `Descuento (${m[1]})`],
  [/^(\d+) × (.+)$/, (m) => `${m[1]} × ${m[2].split(", ").map((x) => TERMS[x] || x).join(", ")}`],
  [/^(\d+) breads$/, (m) => `${m[1]} panes`],
  [/^Checkout [·—] (.+?)( ›)?$/, (m) => `Pagar \u2014 ${m[1]}${m[2] || ""}`],
  [/^View order \((\d+)\)(.*)$/, (m) => `Ver pedido (${m[1]})${m[2]}`],
  [/^Order by (.+) · Free delivery$/, (m) => `Pide antes del ${esDates(m[1])} · Entrega gratis`],
  [/^Order by (.+)$/, (m) => `Pide antes del ${esDates(m[1])}`],
  [/^Arrives(?: (.+))?$/, (m) => (m[1] ? `Llega el ${esDates(m[1])}` : "Llega el")],
  [/^Add [·—] (.+)$/, (m) => `Agregar \u2014 ${m[1]}`],
  [/^Add to order [·—] (.+)$/, (m) => `Agregar al pedido \u2014 ${m[1]}`],
  [/^Added (\d+) to your order ✓$/, (m) => `${m[1]} agregado${m[1] === "1" ? "" : "s"} a tu pedido ✓`],
  [/^Delivery: (.+)\. Change$/, (m) => `Entrega: ${m[1]}. Cambiar`],
  [/^Remove one (.+)$/, (m) => `Quitar un ${m[1]}`],
  [/^Add one (.+) to your order$/, (m) => `Agregar un ${m[1]} a tu pedido`],
  [/^(\d+) (.+) in your order\. Add one more$/, (m) => `${m[1]} ${m[2]} en tu pedido. Agregar otro`],
  [/^Your order, (\d+) loa(f|ves)$/, (m) => `Tu pedido, ${m[1]} ${m[1] === "1" ? "pan" : "panes"}`],
  [/^Show (photo|video) (\d+)$/, (m) => `Ver ${m[1] === "photo" ? "foto" : "video"} ${m[2]}`],
  [/^(.+), (photo|video) (\d+) of (\d+)$/, (m) => `${m[1]}, ${m[2] === "photo" ? "foto" : "video"} ${m[3]} de ${m[4]}`],
  [/^One (fewer|more) (.+)$/, (m) => `${m[1] === "fewer" ? "Uno menos de" : "Uno más de"} ${m[2]}`],
  [/^Up to (\d+) loaves per delivery\.$/, (m) => `Hasta ${m[1]} panes por entrega.`],
  [/^You can order up to (\d+) loaves per delivery\.$/, (m) => `Puedes pedir hasta ${m[1]} panes por entrega.`],
  [/^That address is in ZIP (\d+), outside our delivery area\.$/, (m) => `Esa dirección está en el código postal ${m[1]}, fuera de nuestra zona de entrega.`],
  [/^Pay (\$[\d.,]+)$/, (m) => `Pagar ${m[1]}`],
  [/^Subtotal (\S+)(?: · (\S+) −(\S+))? · Total (\S+) · Delivery included$/, (m) => `Subtotal ${m[1]}${m[2] ? ` · ${m[2]} −${m[3]}` : ""} · Total ${m[4]} · Entrega incluida`],
  [/^Signed in as (.+)\.$/, (m) => `Sesión iniciada como ${m[1]}.`],
  [/^Questions\? Text or call us at$/, () => "¿Preguntas? Escríbenos o llámanos al"],
  [/^Questions\? Text or call (.+) at$/, (m) => `¿Preguntas? Escribe o llama a ${m[1]} al`],
  [/^Questions\? Email$/, () => "¿Preguntas? Escribe a"],
  [/^Order #(\w+) confirmed$/, (m) => `Pedido #${m[1]} confirmado`],
  [/^Delivery: (.+)$/, (m) => `Entrega: ${esDates(m[1])}`],
  [/^Total paid: (\S+)(?: \(code (.+)\))?$/, (m) => `Total pagado: ${m[1]}${m[2] ? ` (código ${m[2]})` : ""}`],
  [/^Check (.+) for a sign-in link\.$/, (m) => `Revisa ${m[1]}: te mandamos un enlace para entrar.`],
  [/^Express checkout · delivers$/, () => "Pago rápido · entrega"],
  [/^You can change the time or cancel until (.+)\.$/, (m) => `Puedes cambiar el horario o cancelar hasta el ${esDates(m[1].replace(/\u00a0/g, " "))}.`],
  [/^Tap again to cancel and refund (\$[\d.,]+)$/, (m) => `Toca otra vez para cancelar y reembolsar ${m[1]}`],
  [/^Cancelled\. We refunded (\$[\d.,]+) to your card\.$/, (m) => `Cancelado. Te reembolsamos ${m[1]} a tu tarjeta.`],
  [/^Your weekly bread, (.+)$/, (m) => `Tu pan semanal, ${m[1]}`],
  [/^Every (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(,?)$/, (m) => `Cada ${ES[m[1]]}${m[2]}`],
  [/^We'll charge your card (.+)\.$/, (m) => `Cobraremos tu tarjeta el ${esDates(m[1].replace(/\u00a0/g, " "))}.`],
  [/^For (\S+@\S+)$/, (m) => `Para ${m[1]}`],
  [/^Cancel (.+)'s order\? They paid (\S+) with Zelle, so send it back to them there\.$/, (m) => `¿Cancelar el pedido de ${m[1]}? Te pagó ${m[2]} por Zelle, así que devuélveselo por ahí.`],
  [/^Cancelled\. Lucy will send your (\S+) back by Zelle\.$/, (m) => `Cancelado. Lucy te devolverá tus ${m[1]} por Zelle.`],
  [/^Weekly customers · (\d+)$/, (m) => `Clientes semanales · ${m[1]}`],
];
/** English → Spanish for one piece of text (or the text unchanged in English, or if there's no translation). */
export function t(s) {
  if (lang !== "es" || s == null) return s;
  const str = String(s), core = str.trim();
  if (!core) return str;
  let out = ES[core] ?? TERMS[core];
  if (out == null) for (const [re, fn] of RULES) { const m = core.match(re); if (m) { out = fn(m); break; } }
  if (out == null) out = esDates(core);
  return out === core ? str : str.replace(core, out);
}

/* ---------- Apply to the page, now and whenever the page changes ---------- */
const ATTRS = ["placeholder", "aria-label", "title"];
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA"]);
function doText(n) {
  const p = n.parentElement;
  if (!p || SKIP.has(p.tagName) || p.closest("[translate=no], .notranslate")) return;
  const v = t(n.nodeValue);
  if (v !== n.nodeValue) n.nodeValue = v;
}
function doEl(el) {
  if (el.closest && el.closest("[translate=no], .notranslate")) return;
  for (const a of ATTRS) if (el.hasAttribute && el.hasAttribute(a)) { const v = t(el.getAttribute(a)); if (v !== el.getAttribute(a)) el.setAttribute(a, v); }
}
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1 || SKIP.has(root.tagName)) return;
  doEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? doText(n) : doEl(n);
}
function langLink() {
  const box = document.querySelector(".top .icons");
  if (!box || box.querySelector(".lang-btn")) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "lang-btn notranslate";
  b.textContent = lang === "es" ? "English" : "Español";
  b.lang = lang === "es" ? "en" : "es";
  b.setAttribute("aria-label", lang === "es" ? "Switch to English" : "Ver en español");
  b.onclick = () => setLang(lang === "es" ? "en" : "es");
  box.prepend(b);
}
function start() {
  document.documentElement.lang = lang;
  langLink();
  if (lang === "es") {
    walk(document.body);
    // The tab title too, including when a page changes it later.
    const tt = () => { const x = t(document.title); if (x !== document.title) document.title = x; };
    tt(); const ti = document.querySelector("title"); if (ti) new MutationObserver(tt).observe(ti, { childList: true, characterData: true, subtree: true });
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") doText(m.target);
        else if (m.type === "attributes") doEl(m.target);
        else m.addedNodes.forEach(walk);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  document.documentElement.classList.remove("i18n-wait");
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
