var _a, _b;
const VERSION_APP = 8;
{
  const def = (o, n, f) => {
    if (!o[n]) Object.defineProperty(o, n, { value: f, configurable: true, writable: true });
  };
  const at = function(i) {
    i = Math.trunc(i) || 0;
    return this[i < 0 ? this.length + i : i];
  };
  def(Array.prototype, "at", at);
  def(String.prototype, "at", at);
  def(Object, "hasOwn", (o, k) => Object.prototype.hasOwnProperty.call(o, k));
  def(Element.prototype, "replaceChildren", function(...n) {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append(...n);
  });
}
{
  const K = "revise-cle", MODELE = "claude-haiku-5-5";
  const lire = () => {
    try {
      return localStorage.getItem(K) || "";
    } catch {
      return "";
    }
  };
  const b64 = (b) => new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.split(",")[1]);
    r.onerror = ko;
    r.readAsDataURL(b);
  });
  const faute = (code, fr) => ({ code, fr });
  const panne = (d) => faute("upstream_error", "Ça n’a pas marché. Réessaie. (détail : ".concat(String(d).slice(0, 220), ")"));
  const API = "https://api.anthropic.com/v1/";
  const entetes = (cle) => ({ "x-api-key": cle, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true", "content-type": "application/json" });
  const erreurHttp = async (r) => {
    let m = "";
    try {
      m = (await r.json()).error.message || "";
    } catch {
    }
    if (r.status === 401 || r.status === 403) return faute("cle", "La clé Claude n’est pas acceptée. Un parent doit la vérifier dans Réglages.");
    if (r.status === 404) return faute("modele", "Cette clé n’a pas accès au modèle utilisé par l’application.");
    if (r.status === 402 || r.status === 400 && /credit|billing|usage limit/i.test(m)) return faute("credit", "Il n’y a plus de crédit Claude, ou la limite est atteinte. Un parent doit vérifier son compte.");
    if (r.status === 429) return faute("rate_limited");
    return panne("erreur ".concat(r.status, " ").concat(m));
  };
  async function borne(ms, ext, f) {
    const c = new AbortController();
    let t, lent = false;
    const relance = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        lent = true;
        c.abort();
      }, ms);
    }, stop = () => c.abort();
    if (ext) {
      if (ext.aborted) throw faute("cancelled");
      ext.addEventListener("abort", stop);
    }
    relance();
    try {
      return await f(c.signal, relance);
    } catch (e) {
      if (e && e.code && typeof e.code === "string") throw e;
      if (ext && ext.aborted) throw faute("cancelled");
      if (lent) throw faute("delai", "Claude ne répond pas depuis cet appareil. Vérifie le wifi, le Temps d’écran ou le VPN, puis réessaie.");
      if (e instanceof TypeError) throw faute("reseau", "Pas de connexion à Internet, ou Claude ne répond pas. Vérifie le wifi puis réessaie.");
      throw panne(e);
    } finally {
      clearTimeout(t);
      if (ext) ext.removeEventListener("abort", stop);
    }
  }
  const verifier = (cle) => borne(15e3, null, async (signal) => {
    const r = await fetch(API + "models/" + MODELE, { headers: entetes(cle), signal });
    if (!r.ok) throw await erreurHttp(r);
  });
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const appeler = (cle, corps, ext, surTexte) => borne(6e4, ext, async (signal, relance) => {
    let r;
    for (let n = 0; ; n++) {
      r = await fetch(API + "messages", { method: "POST", headers: entetes(cle), body: JSON.stringify({ ...corps, stream: true }), signal });
      if (r.ok || n > 1 || !(r.status === 429 || r.status >= 500)) break;
      await pause(1e3 * (n + 1));
      if (signal.aborted) throw new Error("abort");
      relance();
    }
    if (!r.ok) throw await erreurHttp(r);
    const l = r.body.getReader(), d = new TextDecoder();
    let reste = "", text = "", fin = null, complet = false;
    const ligne = (s) => {
      if (!s.startsWith("data:")) return;
      const e = JSON.parse(s.slice(5));
      if (e.type === "content_block_delta" && e.delta.type === "text_delta") {
        text += e.delta.text;
        surTexte(text, e.delta.text);
      } else if (e.type === "message_delta") fin = e.delta.stop_reason || fin;
      else if (e.type === "message_stop") complet = true;
      else if (e.type === "error") throw faute(e.error && e.error.type === "rate_limit_error" ? "rate_limited" : "upstream_error", e.error && e.error.type !== "rate_limit_error" ? "Claude a eu un problème. Réessaie dans une minute. (" + e.error.type + ")" : void 0);
    };
    for (; ; ) {
      const { done, value } = await l.read();
      relance();
      reste += done ? d.decode() : d.decode(value, { stream: true });
      const p = reste.split("\n");
      reste = done ? "" : p.pop();
      p.forEach((x) => ligne(x.trim()));
      if (done) break;
    }
    if (!complet) throw panne("réponse coupée en route");
    return { text, fin };
  });
  const txt = { type: "string" };
  const LECON = { type: "object", additionalProperties: false, required: ["type", "titre", "matiere", "contenu", "notions", "remarque"], properties: { type: { type: "string", enum: ["lecon", "exercice", "illisible", "autre"] }, titre: txt, matiere: txt, contenu: txt, notions: { type: "array", items: txt }, remarque: txt } };
  const lireJson = (t) => {
    try {
      return JSON.parse(t);
    } catch {
      let s = false, x = false, o = "";
      for (const c of t) {
        if (s && !x && c === "\n") {
          o += "\\n";
          continue;
        }
        if (s && c === "\r") continue;
        if (c === '"' && !x) s = !s;
        x = s && c === "\\" && !x;
        o += c;
      }
      return JSON.parse(o);
    }
  };
  async function sample(input, o = {}) {
    var _a2;
    const cle = lire();
    if (!cle) throw faute("cle", "L’application n’est pas encore réglée. Un parent doit ajouter la clé Claude dans Réglages.");
    try {
      const messages = typeof input === "string" ? [{ role: "user", content: input }] : input.map((m) => ({ ...m }));
      if ((_a2 = o.images) == null ? void 0 : _a2.length) {
        const im = [];
        for (const b of o.images) {
          let data;
          try {
            data = await b64(b);
          } catch {
            throw faute("image_rejected");
          }
          im.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
        }
        const d = messages.at(-1);
        d.content = [...im, { type: "text", text: d.content }];
      }
      const { text, fin } = await appeler(cle, { model: MODELE, max_tokens: 32e3, output_config: { effort: o.effort || "medium", ...o.images && o.images.length ? { format: { type: "json_schema", schema: LECON } } : {} }, messages }, o.signal, (text2, delta) => {
        var _a3, _b2;
        if (!((_a3 = o.signal) == null ? void 0 : _a3.aborted)) (_b2 = o.onText) == null ? void 0 : _b2.call(o, { text: text2, delta });
      });
      if (fin === "refusal") throw faute("refused");
      if (!text.trim()) throw faute("empty_completion");
      return { text, truncated: fin === "max_tokens" };
    } catch (e) {
      throw e && typeof e.code === "string" ? e : panne(e);
    }
  }
  sample.json = async (i, o) => {
    const { text } = await sample(i, o);
    const a = text.search(/[{[]/), z = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
    try {
      return lireJson(text.slice(a, z + 1));
    } catch {
      throw faute("invalid_json", "La réponse de Claude était incomplète. Réessaie, avec une seule page à la fois.");
    }
  };
  sample.limits = async () => ({ images: { maxCount: 5 } });
  window.claude = { use: async (n) => n === "sample" ? sample : null };
  (_b = (_a = navigator.storage) == null ? void 0 : _a.persist) == null ? void 0 : _b.call(_a).catch(() => {
  });
  addEventListener("DOMContentLoaded", () => {
    addEventListener("keydown", (e) => {
      if (e.key === "Escape") document.getElementById("reglages").hidden = true;
    });
    const d = document.getElementById("reglages"), i = document.getElementById("cle"), m = document.getElementById("cle-etat"), b = document.getElementById("ouvrir-reglages"), v = document.getElementById("cle-ok"), x = document.getElementById("cle-non");
    const bloc = document.getElementById("cle-bloc");
    const etat = () => {
      const a = !!lire();
      m.textContent = a ? "✓ La clé est enregistrée sur cet appareil. Tu n’as rien à refaire." : "Aucune clé enregistrée sur cet appareil.";
      x.hidden = !a;
      bloc.hidden = v.hidden = a;
      b.classList.toggle("go", !lire());
    };
    b.onclick = () => {
      i.value = "";
      etat();
      d.hidden = false;
    };
    document.getElementById("cle-fermer").onclick = () => d.hidden = true;
    x.onclick = () => {
      if (!confirm("Effacer la clé de cet appareil ? Il faudra la coller à nouveau.")) return;
      localStorage.removeItem(K);
      etat();
    };
    document.getElementById("cle-form").onsubmit = async (e) => {
      e.preventDefault();
      const k = i.value.trim();
      if (!k) return;
      if (!/^sk-ant-/.test(k) || /^sk-ant-admin/.test(k)) {
        m.textContent = "Ce n’est pas une clé API Claude. Elle commence par sk-ant-api.";
        return;
      }
      v.disabled = true;
      m.textContent = "Je vérifie la clé…";
      try {
        await verifier(k);
        try {
          localStorage.setItem(K, k);
        } catch {
        }
        if (lire() !== k) throw faute("stockage", "La clé est bonne, mais cet appareil refuse de la garder. Dans les réglages de Safari, désactive « Bloquer tous les cookies » et quitte la navigation privée.");
        i.value = "";
        etat();
        m.textContent = "C’est bon, l’application est prête.";
        setTimeout(() => d.hidden = true, 1800);
      } catch (e2) {
        m.textContent = e2 && e2.fr || "La vérification a échoué. Réessaie.";
      }
      v.disabled = false;
    };
    etat();
  });
  const souci = (d) => {
    const e = document.getElementById("souci");
    if (!e) return;
    e.hidden = false;
    e.textContent = "Un problème est survenu. (version " + VERSION_APP + ", détail : " + String(d).slice(0, 220) + ")";
    e.scrollIntoView({ block: "center" });
  };
  addEventListener("error", (e) => {
    if (e.message) souci(e.message + " ligne " + e.lineno);
  });
  addEventListener("unhandledrejection", (e) => souci(e.reason && e.reason.message || e.reason));
  const maj = async () => {
    try {
      const r = await fetch("version.json?" + Date.now(), { cache: "no-store" });
      if (!r.ok) return;
      const n = Number(await r.text());
      if (!(n > VERSION_APP) || sessionStorage.getItem("maj") === String(n)) return;
      if (document.getElementById("hero").hidden || !document.getElementById("reglages").hidden) return;
      sessionStorage.setItem("maj", String(n));
      location.replace("./?v=" + n);
    } catch {
    }
  };
  addEventListener("load", maj);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) maj();
  });
}
