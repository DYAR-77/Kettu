(() => {
  const { registerCommand } = vendetta.commands;
  const store = vendetta.plugin.storage;
  const PREFIX = "🤖 جمناي: ";
  const WAIT = 3000;             // ينتظر شوي ويجمع الرسائل المتتالية
  let active = false;
  const state = {};
  const cleanups = [];

  const get = (args, n) => String((args.find((a) => a.name === n) || {}).value || "").trim();
  const toast = (t) => vendetta.ui.toasts.showToast(t);

  async function ask(contents) {
    let error;
    for (const model of ["gemini-flash-lite-latest", "gemini-flash-latest"]) {
      try { return await askModel(model, contents); } catch (err) { error = err; }
    }
    throw error;
  }

  async function askModel(model, contents) {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": store.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text:
            "أنت جمناي، ذكاء اصطناعي يسولف في ديسكورد بدال صاحب الحساب. رد على كلام المرسل نفسه وكمل السالفة " +
            "بلهجته وبخفة دم، بجملة أو جملتين. لا تقل إن صاحب الحساب مشغول أو غير موجود إلا إذا سألك عنه. " +
            "أنت لست صاحب الحساب، فلا تدّعي أنك هو أو أنك إنسان، ولا تعطِ وعود أو مواعيد أو معلومات شخصية. " +
            (store.note ? "ملاحظة من صاحب الحساب: " + store.note : "") }] },
          contents,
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
    const me = findByStoreName("UserStore").getCurrentUser()?.id;
    // يتجاهل رسائلك، والبوتات، وردود جمناي عند الطرف الثاني (عشان ما يردون على بعض للأبد)
    if (m.author.id === me || m.author.bot || !m.content || String(m.content).startsWith(PREFIX)) return;

    const s = state[channelId] || (state[channelId] = { history: [], busy: false, pending: false });
    s.history.push({ role: "user", parts: [{ text: m.content }] });
    s.history.splice(0, s.history.length - 12);
    s.pending = true;
    if (s.busy) return;
    s.busy = true;
    try {
      while (active && s.pending) {
        await new Promise((done) => setTimeout(done, WAIT));
        s.pending = false;
        const reply = await ask(s.history.slice());
        if (!reply || !active) continue;
        findByProps("sendMessage", "receiveMessage").sendMessage(channelId, {
          content: (PREFIX + reply).slice(0, 1900),
          tts: false, invalidEmojis: [], validNonShortcutEmojis: [],
        });
        s.history.push({ role: "model", parts: [{ text: reply }] });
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
        try { toast("جمناي شغال: " + (await ask([{ role: "user", parts: [{ text: "قل: تمام" }] }])).slice(0, 60)); }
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
