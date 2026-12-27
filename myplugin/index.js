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
      const Users = vendetta.metro.findByStoreName("UserStore");

      // الرسالة المحذوفة تبقى وتحتها تنبيه أحمر
      unpatch = vendetta.patcher.before("dispatch", FluxDispatcher, (args) => {
        const e = args[0];
        if (!e || e.type !== "MESSAGE_DELETE") return;
        const msg = Messages.getMessage(e.channelId, e.id);
        // رسائلك أنت والرسائل المخفية تنحذف عادي
        if (!msg || (msg.flags & 64) || msg.author?.id === Users.getCurrentUser()?.id) return;
        args[0] = {
          type: "MESSAGE_EDIT_FAILED_AUTOMOD",
          messageData: { type: 1, message: { channelId: e.channelId, messageId: e.id } },
          errorResponseBody: { code: 200000, message: "🗑️ هذي الرسالة انحذفت" },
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
