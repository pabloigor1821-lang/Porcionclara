// Función serverless (Vercel). La clave NUNCA va en el frontend: se lee de process.env.
// Variables: ANTHROPIC_API_KEY (obligatoria), ANTHROPIC_MODEL (opcional).
const PROMPT = `Eres un lector experto de etiquetas de alimentos chilenos. Recibes 2 imágenes: la primera muestra la marca y el frente del envase; la segunda, la tabla de información nutricional. Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown, con esta estructura exacta:
{"marca":"string o No detectada","nombre_producto":"string","porcion_texto":"string (ej. 30 g o 1 vaso 200 ml)","porcion_gramos_ml":number,"porciones_por_envase":number,"calorias_porcion":number,"grasas_saturadas_g":number,"sodio_mg":number,"azucares_totales_g":number,"proteinas_g":number,"carbohidratos_g":number,"sellos_advertencia_detectados":["string"],"confianza_lectura":"alta | media | baja","observacion_lectura":"string breve si algún dato no se ve claro"}
Reglas: todos los valores son POR PORCIÓN (si la tabla solo trae 100 g, calcula para la porción indicada). Números sin unidades ni comas. carbohidratos_g = hidratos de carbono disponibles. sodio_mg siempre en mg. Si un dato no se ve por reflejos o mala luz, pon 0, explícalo en observacion_lectura y baja la confianza. En sellos_advertencia_detectados incluye solo los sellos negros visibles en el frente, con este texto exacto en mayúsculas: ALTO EN CALORÍAS, ALTO EN SODIO, ALTO EN GRASAS SATURADAS, ALTO EN AZÚCARES; si no hay ninguno, [].`;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ error: "Falta ANTHROPIC_API_KEY en el servidor" });

  const { imagenes } = req.body || {};
  if (!Array.isArray(imagenes) || imagenes.length !== 2) return res.status(400).json({ error: "Se esperan 2 imágenes" });

  const content = [];
  for (const d of imagenes) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(d));
    if (!m) return res.status(400).json({ error: "Formato de imagen no válido" });
    content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
  }
  content.push({ type: "text", text: PROMPT });

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5", max_tokens: 1000, messages: [{ role: "user", content }] }),
    });
    if (!r.ok) return res.status(502).json({ error: "Error del modelo de visión" });
    const data = await r.json();
    const txt = (data.content || []).map((b) => b.text || "").join("");
    const a = txt.indexOf("{"), b = txt.lastIndexOf("}");
    if (a < 0 || b < a) return res.status(502).json({ error: "Respuesta sin JSON" });
    return res.status(200).json(JSON.parse(txt.slice(a, b + 1)));
  } catch (e) {
    return res.status(502).json({ error: "No se pudo analizar la etiqueta" });
  }
}
