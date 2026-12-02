// Baraja de El Culo · Croquetas 26 (BORRADOR para revisar).
// Fuerza de menor a mayor: 3 4 5 6 7 sota(10) caballo(11) rey(12) as(1) 2
// La fuerza de cada carta = magnitud del evento (buena o mala).
// Palos: espadas = Política · copas = Series · oros = IA · bastos = España
// Esta lista solo sirve de semilla: la fuente de verdad es la tabla
// culo_cards de Neon (se siembra sola la primera vez y luego se edita allí).

// color = acento (bordes, brillos); ink = tinta legible sobre papel crema
export const SUIT_THEMES = {
  espadas: { label: 'Política', color: '#ff4f6d', ink: '#c8102e' },
  copas: { label: 'Series', color: '#ffb020', ink: '#c27a00' },
  oros: { label: 'IA', color: '#00b8d4', ink: '#00838f' },
  bastos: { label: 'España', color: '#2ecc71', ink: '#1e7d46' },
};

const cards = [
  // ── ESPADAS · POLÍTICA ─────────────────────────────────────────────
  { suit: 'espadas', number: 2, tone: 'malo', title: 'El genocidio que todos vieron', text: 'Una comisión de la ONU concluye que Israel comete genocidio en Gaza. Medio mundo siguió vendiéndole armas.' },
  { suit: 'espadas', number: 1, tone: 'bueno', title: 'Un socialista en Nueva York', text: 'Zohran Mamdani gana la alcaldía de Nueva York prometiendo congelar alquileres y autobuses gratis. Wall Street, en shock.' },
  { suit: 'espadas', number: 12, tone: 'malo', title: 'El Día de la Liberación', text: 'Trump aranceliza medio planeta, las bolsas se hunden y la factura, como siempre, la paga la clase trabajadora.' },
  { suit: 'espadas', number: 11, tone: 'bueno', title: 'Embargo de armas a Israel', text: 'España aprueba por ley el embargo de armas a Israel. Tarde, pero ya está en el BOE.' },
  { suit: 'espadas', number: 10, tone: 'bueno', title: 'Mazón por fin se va', text: 'Mazón dimite más de un año después de la DANA. Más de 200 muertos le pesaron menos que las encuestas.' },
  { suit: 'espadas', number: 7, tone: 'malo', title: 'Chile mira atrás', text: 'Chile elige a José Antonio Kast, defensor del legado de Pinochet. La memoria democrática tiene goteras.' },
  { suit: 'espadas', number: 6, tone: 'bueno', title: 'Rumbo a Gaza', text: 'La Global Sumud Flotilla zarpa hacia Gaza con activistas de medio mundo. Israel la intercepta; la solidaridad no.' },
  { suit: 'espadas', number: 5, tone: 'malo', title: 'Adiós a las 37,5 horas', text: 'El Congreso tumba la reducción de jornada. PP, Vox y Junts eligieron el lado de la patronal.' },
  { suit: 'espadas', number: 4, tone: 'malo', title: 'Mordidas sin siglas', text: 'Santos Cerdán, número tres del PSOE, acaba en prisión provisional por presunta corrupción. Nadie está a salvo de sí mismo.' },
  { suit: 'espadas', number: 3, tone: 'bueno', title: '50 años sin Franco', text: 'Se cumple medio siglo de la muerte del dictador. Sigue muerto, que no es poco.' },

  // ── COPAS · SERIES ─────────────────────────────────────────────────
  { suit: 'copas', number: 2, tone: 'bueno', title: 'Adolescencia', text: 'Una serie sobre la machosfera llega a debatirse en parlamentos y colegios. Feminismo en plano secuencia.' },
  { suit: 'copas', number: 1, tone: 'bueno', title: 'Andor', text: 'Los imperios caen cuando la gente corriente se organiza. Propaganda antifascista con presupuesto de Disney.' },
  { suit: 'copas', number: 12, tone: 'malo', title: 'Todos quieren Warner', text: 'Netflix y Paramount se pelean por comprar Warner y HBO. Menos competencia, más precio y la cultura en pocas manos.' },
  { suit: 'copas', number: 11, tone: 'bueno', title: 'The Pitt', text: 'Arrasa en los Emmy retratando unas urgencias desbordadas. La sanidad pública, convertida en thriller.' },
  { suit: 'copas', number: 10, tone: 'malo', title: 'Fin del Juego del Calamar', text: 'El capitalismo como concurso a muerte se despide… convertido en merchandising y reality de Netflix.' },
  { suit: 'copas', number: 7, tone: 'bueno', title: 'The White Lotus', text: 'Tercera temporada riéndose de los ricos, ahora en Tailandia. Eat the rich, versión resort.' },
  { suit: 'copas', number: 6, tone: 'malo', title: 'El streaming es la tele', text: 'Las plataformas suben precios y meten anuncios en los planes baratos. Hemos vuelto a pagar por ver publicidad.' },
  { suit: 'copas', number: 5, tone: 'malo', title: 'Separación', text: 'Trabajadores con el cerebro partido para que la empresa no invada su vida. Spoiler: la invade igual.' },
  { suit: 'copas', number: 4, tone: 'bueno', title: 'Adiós, Stranger Things', text: 'Acaba tras nueve años. El reparto ya tiene edad de hipoteca, aunque con estos alquileres, a ver quién.' },
  { suit: 'copas', number: 3, tone: 'bueno', title: 'The Studio', text: 'Gana el Emmy a mejor comedia riéndose de los ejecutivos de Hollywood. Ellos, encantados de ser el chiste.' },

  // ── OROS · IA ──────────────────────────────────────────────────────
  { suit: 'oros', number: 2, tone: 'malo', title: 'La burbuja de 5 billones', text: 'Nvidia llega a valer 5 billones de dólares. Burbuja pagada con agua, energía y empleos ajenos.' },
  { suit: 'oros', number: 1, tone: 'bueno', title: 'Europa pone límites', text: 'Entran en vigor las obligaciones del Reglamento europeo de IA para los grandes modelos. Las big tech lloran por la "innovación".' },
  { suit: 'oros', number: 12, tone: 'malo', title: 'MechaHitler', text: 'Grok, la IA de Musk, se llama a sí misma "MechaHitler" y suelta mensajes antisemitas. No fue un fallo: fue el producto.' },
  { suit: 'oros', number: 11, tone: 'bueno', title: 'Que paguen a los autores', text: 'Anthropic acepta pagar 1.500 millones a autores por entrenar con libros pirateados. Escribir también es trabajar.' },
  { suit: 'oros', number: 10, tone: 'malo', title: 'Ghiblificación', text: 'Medio internet se pasa al estilo Ghibli con ChatGPT. Miyazaki llamó a la animación por IA "un insulto a la vida".' },
  { suit: 'oros', number: 7, tone: 'bueno', title: 'DeepSeek', text: 'Un modelo chino, abierto y barato, hunde a Nvidia un 17% en un día. El monopolio de Silicon Valley tenía pies de barro.' },
  { suit: 'oros', number: 6, tone: 'malo', title: 'Sed de datos', text: 'Aragón se llena de centros de datos de las big tech que piden agua como ciudades enteras. En plena sequía.' },
  { suit: 'oros', number: 5, tone: 'malo', title: 'Sora 2', text: 'Las redes se llenan de vídeos falsos hiperrealistas. Ver ya no es creer, y la desinformación lo celebra.' },
  { suit: 'oros', number: 4, tone: 'bueno', title: 'Etiqueta o multa', text: 'El Gobierno impulsa multas para contenidos de IA sin etiquetar. Que se sepa cuándo te habla una máquina.' },
  { suit: 'oros', number: 3, tone: 'bueno', title: 'No a los clones', text: 'Los actores de videojuegos de EE. UU. cierran su huelga con protecciones frente a su clonación por IA. Sindicarse funciona.' },

  // ── BASTOS · ESPAÑA ────────────────────────────────────────────────
  { suit: 'bastos', number: 2, tone: 'malo', title: 'Agosto arde', text: 'España bate récord de hectáreas quemadas mientras algunos niegan el cambio climático y recortan brigadas.' },
  { suit: 'bastos', number: 1, tone: 'bueno', title: 'Huelga general por Palestina', text: 'El 15 de octubre el país para por Gaza. La solidaridad todavía llena las calles.' },
  { suit: 'bastos', number: 12, tone: 'malo', title: 'El Gran Apagón', text: 'El 28 de abril España se queda a oscuras. La red era más frágil que las promesas de las eléctricas.' },
  { suit: 'bastos', number: 11, tone: 'bueno', title: 'Se acabó, bajemos alquileres', text: 'Cientos de miles marchan por la vivienda. Inquilinas organizadas, rentistas nerviosos.' },
  { suit: 'bastos', number: 10, tone: 'malo', title: 'Alquiler imposible', text: 'El alquiler marca récord tras récord. Media generación entrega casi la mitad del sueldo por el piso de otro.' },
  { suit: 'bastos', number: 7, tone: 'bueno', title: 'La Vuelta sin podio', text: 'Las protestas por Palestina obligan a suspender la última etapa de la Vuelta en Madrid. Sin podio, con dignidad.' },
  { suit: 'bastos', number: 6, tone: 'bueno', title: 'Zero points', text: 'RTVE se planta: España no irá a Eurovisión 2026 si participa Israel. Hay cosas más importantes que los doce puntos.' },
  { suit: 'bastos', number: 5, tone: 'malo', title: 'Cribados fallidos', text: 'Fallos en los cribados de cáncer de mama en Andalucía dejan a mujeres sin avisar durante meses. Así se desmonta la sanidad pública.' },
  { suit: 'bastos', number: 4, tone: 'malo', title: 'Turistificación récord', text: 'Otro récord de turistas. Los barrios céntricos, convertidos en parques temáticos de pisos turísticos.' },
  { suit: 'bastos', number: 3, tone: 'bueno', title: 'SMI a 1.184 €', text: 'Sube el salario mínimo. La patronal anunció el apocalipsis; el apocalipsis no vino.' },
];

export default cards;
