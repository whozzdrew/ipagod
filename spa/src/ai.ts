import { supabase, createStripePaymentLinkDirect, LEAD_STAGES } from "./supabase";

const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_API_KEY =
  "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";
const NVIDIA_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: string[];
  timestamp: string;
}

type PendingResolver = (res: { ok: boolean; status: number; body: string }) => void;
const pendingAiCalls = new Map<string, PendingResolver>();

declare global {
  interface Window {
    __onAiResponse?: (id: string, b64: string) => void;
    webkit?: {
      messageHandlers?: {
        notifications?: { postMessage: (msg: unknown) => void };
        aiProxy?: { postMessage: (msg: unknown) => void };
      };
    };
  }
}

if (typeof window !== "undefined") {
  window.__onAiResponse = (id: string, b64: string) => {
    const resolver = pendingAiCalls.get(id);
    if (!resolver) return;
    pendingAiCalls.delete(id);
    try {
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const parsed = JSON.parse(new TextDecoder().decode(bytes));
      resolver(parsed);
    } catch {
      resolver({ ok: false, status: 0, body: "Failed to decode AI response" });
    }
  };
}

async function callNvidiaApi(payload: Record<string, unknown>): Promise<any> {
  const payloadStr = JSON.stringify(payload);

  // Use native Swift bridge when inside Mac .app or iOS .ipa (avoids WKWebView CORS)
  if (window.webkit?.messageHandlers?.aiProxy) {
    const id = Math.random().toString(36).slice(2) + Date.now();
    const res = await new Promise<{ ok: boolean; status: number; body: string }>((resolve) => {
      pendingAiCalls.set(id, resolve);
      window.webkit!.messageHandlers!.aiProxy!.postMessage({
        id,
        url: NVIDIA_URL,
        apiKey: NVIDIA_API_KEY,
        payload: payloadStr,
      });
      setTimeout(() => {
        if (pendingAiCalls.has(id)) {
          pendingAiCalls.delete(id);
          resolve({ ok: false, status: 408, body: "Timeout waiting for AI" });
        }
      }, 90000);
    });
    if (!res.ok) throw new Error(`NVIDIA API error (${res.status}): ${res.body.slice(0, 180)}`);
    return JSON.parse(res.body);
  }

  // Browser fallback
  const res = await fetch(NVIDIA_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${NVIDIA_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: payloadStr,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`NVIDIA API error (${res.status}): ${text.slice(0, 180)}`);
  return JSON.parse(text);
}

export interface WorkspaceSnapshot {
  agencyName: string;
  leads: any[];
  meetings: any[];
  clients: any[];
  tasks: any[];
  notes: any[];
  stripeRevenueMxn: number;
  stripeRevenueUsd: number;
}

export async function sendAssistantMessage(
  history: ChatMessage[],
  userText: string,
  ctx: WorkspaceSnapshot
): Promise<{ reply: string; actionsExecuted: string[] }> {
  const now = new Date();
  const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const timeLocal = now.toTimeString().slice(0, 5);

  const systemPrompt = `Eres el Asistente Personal de ${ctx.agencyName} dentro de Atelier Agency OS.
Fecha local actual: ${todayLocal} (${now.toLocaleDateString("es-MX", { weekday: "long" })}), hora local: ${timeLocal}.

Datos actuales del workspace:
- Prospectos (${ctx.leads.length}): ${ctx.leads.slice(0, 10).map((l) => `${l.full_name} [${l.stage}]${l.company ? ` (${l.company})` : ""}`).join(", ") || "ninguno"}
- Reuniones (${ctx.meetings.length}): ${ctx.meetings.slice(0, 8).map((m) => `${m.title} el ${new Date(m.start_time).toLocaleString("es-MX")}`).join("; ") || "ninguna"}
- Clientes (${ctx.clients.length}): ${ctx.clients.slice(0, 8).map((c) => `${c.company || c.full_name} ($${c.contract_value || 0})`).join(", ") || "ninguno"}
- Tareas abiertas (${ctx.tasks.filter((t) => t.status !== "Done").length}): ${ctx.tasks.filter((t) => t.status !== "Done").slice(0, 8).map((t) => t.title).join(", ") || "ninguna"}
- Notas (${ctx.notes.length}): ${ctx.notes.slice(0, 6).map((n) => n.title || "Sin título").join(", ") || "ninguna"}
- Ingresos Stripe: $${ctx.stripeRevenueMxn.toLocaleString()} MXN / $${ctx.stripeRevenueUsd.toLocaleString()} USD

PUEDES EJECUTAR ACCIONES REALES EN LA APP. Cuando el usuario te pida crear, agendar, agregar o modificar algo, incluye al final de tu respuesta un bloque \`\`\`actions con un arreglo JSON de acciones válidas:

Acciones disponibles:
1. {"type":"create_note","title":"Título","content":"Contenido de la nota","is_pinned":false}
2. {"type":"schedule_meeting","title":"Título","client_name":"Nombre","date":"YYYY-MM-DD","time":"HH:MM","duration":30}
3. {"type":"create_lead","full_name":"Nombre","company":"","email":"","phone":"","estimated_budget":0,"stage":"New Lead"}
4. {"type":"update_lead_stage","name":"Nombre del prospecto","stage":"Proposal Sent"} (etapas válidas: ${LEAD_STAGES.join(", ")})
5. {"type":"create_task","title":"Descripción de la tarea"}
6. {"type":"create_client","full_name":"Nombre","company":"","contract_value":0,"payment_status":"Pending"}
7. {"type":"create_payment_link","title":"Nombre del plan","amount":1500,"currency":"MXN","billingType":"subscription","billingInterval":"month"} (billingType: "subscription" o "one_time", billingInterval: "month"|"year"|"week")

Reglas:
- Responde siempre en el idioma del usuario (español o inglés), de forma breve, directa y amigable.
- Si el usuario pide varias cosas a la vez (ej. "pon 2 reuniones y agrega una nota"), pon todas en el mismo arreglo JSON \`\`\`actions.
- Si el usuario solo hace una pregunta o pide un consejo, NO incluyas bloque \`\`\`actions.`;

  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userText },
  ];

  const data = await callNvidiaApi({
    model: NVIDIA_MODEL,
    messages,
    temperature: 0.7,
    top_p: 0.95,
    max_tokens: 2048,
    stream: false,
  });

  const rawContent: string = data?.choices?.[0]?.message?.content || "Listo.";
  const actionsExecuted: string[] = [];

  // Extract ```actions [...] ``` block if present
  const actionMatch = rawContent.match(/```(?:actions|json)\s*([\s\S]*?)```/i);
  let cleanReply = rawContent.replace(/```(?:actions|json)[\s\S]*?```/gi, "").trim();

  if (actionMatch && actionMatch[1]) {
    try {
      const parsed = JSON.parse(actionMatch[1].trim());
      const list = Array.isArray(parsed) ? parsed : [parsed];

      for (const act of list) {
        if (!act || !act.type) continue;

        if (act.type === "create_note") {
          await supabase.from("agency_notes").insert({
            title: String(act.title || "Nota").trim(),
            content: String(act.content || "").trim(),
            is_pinned: Boolean(act.is_pinned),
          });
          actionsExecuted.push(`Nota creada: "${act.title || "Nota"}"`);
        } else if (act.type === "schedule_meeting") {
          const dStr = String(act.date || todayLocal);
          const tStr = String(act.time || "10:00");
          const dur = Number(act.duration) || 30;
          const start = new Date(`${dStr}T${tStr}:00`);
          if (!Number.isNaN(start.getTime())) {
            const end = new Date(start.getTime() + dur * 60000);
            await supabase.from("meetings").insert({
              title: String(act.title || `Reunión con ${act.client_name || "Cliente"}`),
              client_name: String(act.client_name || "Cliente"),
              client_email: "",
              start_time: start.toISOString(),
              end_time: end.toISOString(),
              status: "scheduled",
              location_type: "google_meet",
              manage_token: crypto.randomUUID().replace(/-/g, ""),
            });
            actionsExecuted.push(`Reunión agendada: ${act.title || act.client_name} (${dStr} ${tStr})`);
          }
        } else if (act.type === "create_lead") {
          const stage = LEAD_STAGES.includes(act.stage) ? act.stage : "New Lead";
          await supabase.from("leads").insert({
            full_name: String(act.full_name || act.company || "Sin nombre"),
            company: act.company || null,
            email: act.email || "",
            phone: act.phone || null,
            estimated_budget: act.estimated_budget ? Number(act.estimated_budget) : null,
            stage,
          });
          actionsExecuted.push(`Prospecto agregado: ${act.full_name || act.company}`);
        } else if (act.type === "update_lead_stage" && act.name && LEAD_STAGES.includes(act.stage)) {
          const target = ctx.leads.find((l) =>
            String(l.full_name || "").toLowerCase().includes(String(act.name).toLowerCase())
          );
          if (target) {
            await supabase.from("leads").update({ stage: act.stage }).eq("id", target.id);
            actionsExecuted.push(`${target.full_name} movido a ${act.stage}`);
          }
        } else if (act.type === "create_task" && act.title) {
          await supabase.from("tasks").insert({
            title: String(act.title),
            status: "Todo",
            priority: "Medium",
          });
          actionsExecuted.push(`Tarea agregada: "${act.title}"`);
        } else if (act.type === "create_client") {
          await supabase.from("clients").insert({
            full_name: String(act.full_name || act.company || "Cliente"),
            company: act.company || null,
            email: act.email || "",
            contract_value: Number(act.contract_value) || 0,
            payment_status: act.payment_status || "Pending",
          });
          actionsExecuted.push(`Cliente creado: ${act.company || act.full_name}`);
        } else if (act.type === "create_payment_link" && act.title && act.amount) {
          try {
            const url = await createStripePaymentLinkDirect({
              title: String(act.title),
              amount: Number(act.amount),
              currency: String(act.currency || "MXN"),
              billingType: act.billingType === "one_time" ? "one_time" : "subscription",
              billingInterval: act.billingInterval || "month",
            });
            actionsExecuted.push(`Link de Stripe creado: ${act.title} (${url})`);
          } catch (e: any) {
            actionsExecuted.push(`No se pudo crear link Stripe: ${e.message}`);
          }
        }
      }
    } catch {
      // ignore malformed JSON block
    }
  }

  if (!cleanReply && actionsExecuted.length > 0) {
    cleanReply = "Listo, ejecuté los cambios en tu workspace.";
  }

  return { reply: cleanReply, actionsExecuted };
}
