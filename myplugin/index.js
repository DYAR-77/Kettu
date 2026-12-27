(() => {
  const { registerCommand } = vendetta.commands;
  let unregister, unpatch;

  // الحروف اللي تتصل باللي بعدها
  const JOIN = "ئبتثجحخسشصضطظعغفقكلمنهي";

  function stretch(text) {
    const c = Array.from(text);
    return c.map((ch, i) => {
      const next = c[i + 1] || "";
      const ok = JOIN.includes(ch) && /[\u0621-\u064A]/.test(next) && next !== "ء"
        && !(ch === "ل" && "اأإآ".includes(next));
      return ok ? ch + "ـ" : ch;
    }).join("");
  }

  // حروف إنجليزية مزخرفة (Bold Fraktur)
  function fancy(text) {
    return text.replace(/[A-Za-z]/g, (ch) => {
      const code = ch.charCodeAt(0);
      return String.fromCodePoint(code < 97 ? 0x1D56C + code - 65 : 0x1D586 + code - 97);
    });
  }

  const STYLES = {
    "1": (t) => fancy(stretch(t)),
    "2": (t) => "『 " + fancy(stretch(t)) + " 』",
    "3": (t) => "꧁༺ " + fancy(stretch(t)) + " ༻꧂",
    "4": (t) => "✦•┈๑⋅⋯ " + fancy(stretch(t)) + " ⋯⋅๑┈•✦",
  };

  const option = (name, description, required) => ({
    name, displayName: name, description, displayDescription: description,
    required, type: 3,
  });

  return {
    onLoad() {
      const { FluxDispatcher } = vendetta.metro.common;
      const Messages = vendetta.metro.findByStoreName("MessageStore");

      // الرسالة المحذوفة تبقى ويتعلم عليها
      const MARK = "🗑️ *انحذفت*";
      unpatch = vendetta.patcher.before("dispatch", FluxDispatcher, (args) => {
        const e = args[0];
        if (!e || e.type !== "MESSAGE_DELETE") return;
        const channelId = e.channelId, id = e.id;
        const msg = Messages.getMessage(channelId, id);
        if (!msg) return void vendetta.ui.toasts.showToast("انحذفت رسالة ما كانت محملة عندك");
        if ((msg.flags & 64) || String(msg.content).includes(MARK)) return;
        const text = msg.content || "(صورة أو ملف)";
        vendetta.ui.toasts.showToast("🗑️ " + (msg.author?.username || "") + ": " + text.slice(0, 100));
        args[0] = {
          type: "MESSAGE_UPDATE",
          message: { id, channel_id: channelId, guild_id: e.guildId, content: text + "\n" + MARK },
        };
        return args;
      });

      unregister = registerCommand({
        name: "زخرف",
        displayName: "زخرف",
        description: "يزخرف كلامك ويرسله",
        displayDescription: "يزخرف كلامك ويرسله",
        options: [
          option("الكلام", "اكتب الكلام", true),
          option("الشكل", "رقم من 1 إلى 4", false),
        ],
        applicationId: "-1",
        inputType: 1,
        type: 1,
        execute(args) {
          const get = (n) => (args.find((a) => a.name === n) || {}).value;
          const style = STYLES[String(get("الشكل") || "2").trim()] || STYLES["2"];
          return { content: style(String(get("الكلام") || "")) };
        },
      });
    },
    onUnload() {
      if (unregister) unregister();
      if (unpatch) unpatch();
    },
  };
})()
