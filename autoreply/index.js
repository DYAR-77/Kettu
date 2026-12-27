(() => {
  const { registerCommand } = vendetta.commands;
  const store = vendetta.plugin.storage;
  const PREFIX = "🤖 رد تلقائي: ";
  const GAP = 30000;            // أقل وقت بين ردين لنفس الشخص
  const LIMIT = 5;              // أقصى ردود لكل شخص في التشغيلة
  const PAUSE = 10 * 60000;     // إذا رديت بنفسك يوقف عن هالمحادثة
  let active = false;
  const state = {};
  const cleanups = [];

  const get = (args, n) => String((args.find((a) => a.name === n) || {}).value || "").trim();
  const toast = (t) => vendetta.ui.toasts.showToast(t);

  async function ask(text) {
    let error;
    for (const model of ["gemini-flash-lite-latest", "gemini-flash-latest"]) {
      try { return await askModel(model, text); } catch (err) { error = err; }
    }
    throw error;
  }

  async function askModel(model, text) {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": store.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text:
            "أنت رد تلقائي لشخص مشغول في ديسكورد. رد بجملة أو جملتين بلهجة المرسل. " +
            "لا تدّعي أنك صاحب الحساب، ولا تعطِ وعود أو مواعيد أو معلومات شخصية. " +
            (store.note ? "ملاحظة من صاحب الحساب: " + store.note : "") }] },
          contents: [{ role: "user", parts: [{ text }] }],
        }),
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || res.status);
    return (data.candidates?.[0]?.content?.parts || [])
      .filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
  }

  async function onMessage(e) {
    const m = e.message;
    if (!active || e.optimistic || !m?.author) return;
    const { findByStoreName, findByProps } = vendetta.metro;
    const channelId = e.channelId || m.channel_id;
    if (findByStoreName("ChannelStore").getChannel(channelId)?.type !== 1) return; // الخاص فقط
    const s = state[channelId] || (state[channelId] = { last: 0, count: 0, until: 0, busy: false });
    const me = findByStoreName("UserStore").getCurrentUser()?.id;
    if (m.author.id === me) {
      if (!String(m.content).startsWith(PREFIX)) s.until = Date.now() + PAUSE;
      return;
    }
    if (m.author.bot) return;
    if (!m.content) return void toast("وصلت رسالة بدون نص");
    const now = Date.now();
    const why = s.busy ? "لسه أجهز الرد" : now < s.until ? "ساكت لأنك كتبت قبل شوي"
      : now - s.last < GAP ? "توني رديت" : s.count >= LIMIT ? "وصلت الحد" : "";
    if (why) return void toast("ما رديت: " + why);
    toast("وصلت رسالة، أسأل جمناي...");
    s.busy = true;
    try {
      const reply = await ask(m.content);
      if (!reply) toast("جمناي رجع رد فاضي");
      if (reply && active && Date.now() >= s.until) {
        findByProps("sendMessage", "receiveMessage").sendMessage(channelId, {
          content: (PREFIX + reply).slice(0, 1900),
          tts: false, invalidEmojis: [], validNonShortcutEmojis: [],
        });
        s.last = Date.now();
        s.count++;
        toast("انرسل الرد ✅");
      }
    } catch (err) {
      toast("خطأ جمناي: " + String(err.message || err).slice(0, 120));
    } finally {
      s.busy = false;
    }
  }

  const command = (name, description, options, execute) => registerCommand({
    name, displayName: name, description, displayDescription: description,
    options: options.map(([n, required]) => ({
      name: n, displayName: n, description: n, displayDescription: n, required, type: 3,
    })),
    applicationId: "-1", inputType: 1, type: 1, execute,
  });

  return {
    onLoad() {
      const { FluxDispatcher } = vendetta.metro.common;
      FluxDispatcher.subscribe("MESSAGE_CREATE", onMessage);
      cleanups.push(() => FluxDispatcher.unsubscribe("MESSAGE_CREATE", onMessage));

      cleanups.push(command("مفتاح", "يحفظ مفتاح جمناي في جهازك", [["المفتاح", true]], (args) => {
        store.key = get(args, "المفتاح");
        toast("انحفظ المفتاح");
      }));

      cleanups.push(command("فحص", "يفحص المفتاح وجمناي", [], () => { (async () => {
        if (!store.key) return void toast("ما فيه مفتاح");
        try { toast("جمناي شغال: " + (await ask("قل: تمام")).slice(0, 60)); }
        catch (err) { toast("خطأ جمناي: " + String(err.message || err).slice(0, 120)); }
      })(); }));

      cleanups.push(command("ردود", "يشغل أو يطفي الرد التلقائي", [["ملاحظة", false]], (args) => {
        if (!store.key) return void toast("حط المفتاح أول: /مفتاح");
        active = !active;
        if (active) {
          store.note = get(args, "ملاحظة");
          for (const k in state) delete state[k];
        }
        toast(active ? "الرد التلقائي شغال ✅" : "الرد التلقائي وقف ⛔");
      }));
    },
    onUnload() {
      active = false;
      cleanups.splice(0).forEach((f) => f());
    },
  };
})()
