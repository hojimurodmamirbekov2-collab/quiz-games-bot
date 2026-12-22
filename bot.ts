import "dotenv/config";
import fs from "fs";
import path from "path";
import { Telegraf, Markup, Context } from "telegraf";

type Role = "USER" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";

interface ChannelConfig {
  chatId: string;
  title: string;
  url: string;
}

interface BotUser {
  telegramId: string;
  firstName: string;
  username?: string;
  role: Role;
  score: number;
  level: number;
  streak: number;
}

interface BotState {
  superAdminId: string;
  forceSubscription: boolean;
  channels: ChannelConfig[];
  users: Record<string, BotUser>;
}

const BOT_TOKEN = process.env.BOT_TOKEN || "";
const WEBAPP_URL = process.env.WEBAPP_URL || "https://example.com";
const SUPER_ADMIN_ID = process.env.SUPER_ADMIN_ID || "7092119152";
const STATE_FILE = path.join(process.cwd(), "bot-data.json");

if (!BOT_TOKEN) {
  console.error("XATO: BOT_TOKEN muhit o‘zgaruvchisi kiritilmagan.");
  process.exit(1);
}

function loadState(): BotState {
  if (fs.existsSync(STATE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8")) as BotState;
      parsed.superAdminId = SUPER_ADMIN_ID;
      if (!parsed.users[SUPER_ADMIN_ID]) {
        parsed.users[SUPER_ADMIN_ID] = {
          telegramId: SUPER_ADMIN_ID,
          firstName: "Bosh Admin",
          role: "SUPER_ADMIN",
          score: 0,
          level: 1,
          streak: 0,
        };
      } else {
        parsed.users[SUPER_ADMIN_ID].role = "SUPER_ADMIN";
      }
      return parsed;
    } catch {
      // Fayl o‘qilmasa yangi holat yaratiladi
    }
  }

  const initial: BotState = {
    superAdminId: SUPER_ADMIN_ID,
    forceSubscription: false,
    channels: [],
    users: {
      [SUPER_ADMIN_ID]: {
        telegramId: SUPER_ADMIN_ID,
        firstName: "Bosh Admin",
        role: "SUPER_ADMIN",
        score: 0,
        level: 1,
        streak: 0,
      },
    },
  };
  saveState(initial);
  return initial;
}

function saveState(state: BotState): void {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf-8");
}

function ensureUser(ctx: Context, state: BotState): BotUser | null {
  if (!ctx.from) return null;
  const id = String(ctx.from.id);
  const isSuper = id === SUPER_ADMIN_ID;

  if (!state.users[id]) {
    state.users[id] = {
      telegramId: id,
      firstName: ctx.from.first_name || "Foydalanuvchi",
      username: ctx.from.username,
      role: isSuper ? "SUPER_ADMIN" : "USER",
      score: 0,
      level: 1,
      streak: 1,
    };
  } else {
    state.users[id].firstName = ctx.from.first_name || state.users[id].firstName;
    state.users[id].username = ctx.from.username;
    if (isSuper) state.users[id].role = "SUPER_ADMIN";
  }

  saveState(state);
  return state.users[id];
}

async function checkSubscriptions(botInstance: Telegraf<Context>, userId: number, state: BotState) {
  if (!state.forceSubscription || state.channels.length === 0) {
    return { ok: true, missing: [] as ChannelConfig[] };
  }

  const missing: ChannelConfig[] = [];
  for (const ch of state.channels) {
    try {
      const member = await botInstance.telegram.getChatMember(ch.chatId, userId);
      if (["left", "kicked", "restricted"].includes(member.status)) {
        missing.push(ch);
      }
    } catch {
      missing.push(ch);
    }
  }

  return { ok: missing.length === 0, missing };
}

function mainMenuKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.webApp("🚀 PRO PLUS Web App'ni ochish", WEBAPP_URL)],
    [Markup.button.callback("📚 Quiz (25 kategoriya)", "ACT_QUIZ"), Markup.button.callback("🎮 Games (5 o‘yin)", "ACT_GAMES")],
    [Markup.button.callback("🏆 Ranking", "ACT_RANKING"), Markup.button.callback("📅 Daily Challenge", "ACT_DAILY")],
    [Markup.button.callback("🎖 Achievements", "ACT_ACH"), Markup.button.callback("👤 Profile", "ACT_PROFILE")],
    [Markup.button.callback("⚙️ Settings", "ACT_SETTINGS")],
  ]);
}

const bot = new Telegraf(BOT_TOKEN);

bot.start(async (ctx) => {
  const state = loadState();
  const user = ensureUser(ctx, state);
  if (!user) return;

  const sub = await checkSubscriptions(bot, ctx.from.id, state);
  if (!sub.ok) {
    const rows = sub.missing.map((ch) => [Markup.button.url(`➕ ${ch.title}`, ch.url)]);
    rows.push([Markup.button.callback("✅ Obunani tekshirish", "VERIFY_SUB")]);
    return ctx.reply(
      "Bot va Web App'dan foydalanish uchun quyidagi kanallarga obuna bo‘ling:",
      Markup.inlineKeyboard(rows)
    );
  }

  await ctx.reply(
    `Xush kelibsiz, ${user.firstName}!\nRol: ${user.role}\nBall: ${user.score} | Level: ${user.level}`,
    mainMenuKeyboard()
  );
});

bot.action("VERIFY_SUB", async (ctx) => {
  if (!ctx.from) return;
  const state = loadState();
  ensureUser(ctx, state);
  const sub = await checkSubscriptions(bot, ctx.from.id, state);

  if (!sub.ok) {
    return ctx.answerCbQuery("Hali barcha kanallarga obuna bo‘lmadingiz!", { show_alert: true });
  }

  await ctx.answerCbQuery("Obuna tasdiqlandi!");
  await ctx.editMessageText("Obuna tasdiqlandi! Asosiy menyu:", mainMenuKeyboard());
});

bot.command("menu", async (ctx) => {
  const state = loadState();
  ensureUser(ctx, state);
  await ctx.reply("Asosiy menyu:", mainMenuKeyboard());
});

bot.command("quiz", async (ctx) => {
  await ctx.reply(
    "Quiz bo‘limi (25 kategoriya, EASY/MEDIUM/HARD, 20 savol):",
    Markup.inlineKeyboard([[Markup.button.webApp("📚 Quiz'ni ochish", WEBAPP_URL)]])
  );
});

bot.command("games", async (ctx) => {
  await ctx.reply(
    "Games bo‘limi (5 ta o‘yin: Harflarni joylashtirish, So‘zni top, Puzzle, X/O, Memory Cards):",
    Markup.inlineKeyboard([[Markup.button.webApp("🎮 O‘yinlarni ochish", WEBAPP_URL)]])
  );
});

bot.command("profile", async (ctx) => {
  const state = loadState();
  const user = ensureUser(ctx, state);
  if (!user) return;

  await ctx.reply(
    `👤 Profil\nIsm: ${user.firstName}\nTelegram ID: ${user.telegramId}\nRol: ${user.role}\nBall: ${user.score}\nLevel: ${user.level}\nStreak: ${user.streak} kun`
  );
});

bot.command("ranking", async (ctx) => {
  const state = loadState();
  ensureUser(ctx, state);
  const top = Object.values(state.users).sort((a, b) => b.score - a.score).slice(0, 10);
  await ctx.reply(top.length ? `🏆 TOP Reyting:\n${top.map((u, i) => `${i + 1}. ${u.firstName} — ${u.score} ball`).join("\n")}` : "Reyting bo‘sh.");
});

bot.command("help", async (ctx) => {
  await ctx.reply("/start, /menu, /quiz, /games, /profile, /ranking, /help, /admin");
});

bot.command("admin", async (ctx) => {
  const state = loadState();
  const user = ensureUser(ctx, state);
  if (!user || !["ADMIN", "SUPER_ADMIN", "MODERATOR"].includes(user.role)) {
    return ctx.reply("Sizda admin huquqi mavjud emas.");
  }

  await ctx.reply(
    `🛡️ Admin Panel (${user.role})\n` +
      `Majburiy obuna: ${state.forceSubscription ? "ON" : "OFF"}\n` +
      `Buyruqlar (Bosh Admin 7092119152):\n` +
      `/setadmin <id> <ADMIN|MODERATOR|USER>\n` +
      `/forcesub <on|off>\n` +
      `/addchannel <chat_id> <nomi> <link>`
  );
});

bot.command("setadmin", async (ctx) => {
  const state = loadState();
  const actor = ensureUser(ctx, state);
  if (!actor || actor.role !== "SUPER_ADMIN") {
    return ctx.reply("Faqat Bosh Admin (7092119152) rol o‘zgartira oladi.");
  }

  const parts = ctx.message.text.trim().split(/\s+/);
  const targetId = parts[1];
  const newRole = (parts[2]?.toUpperCase() || "") as Role;

  if (!targetId || !["ADMIN", "MODERATOR", "USER"].includes(newRole)) {
    return ctx.reply("Namuna: /setadmin 123456789 ADMIN");
  }
  if (targetId === SUPER_ADMIN_ID) {
    return ctx.reply("Bosh Admin (7092119152) rolini o‘zgartirib bo‘lmaydi.");
  }

  if (!state.users[targetId]) {
    state.users[targetId] = {
      telegramId: targetId,
      firstName: `User ${targetId}`,
      role: newRole,
      score: 0,
      level: 1,
      streak: 0,
    };
  } else {
    state.users[targetId].role = newRole;
  }

  saveState(state);
  await ctx.reply(`${targetId} uchun ${newRole} tayinlandi.`);
});

bot.command("forcesub", async (ctx) => {
  const state = loadState();
  const actor = ensureUser(ctx, state);
  if (!actor || !["ADMIN", "SUPER_ADMIN"].includes(actor.role)) {
    return ctx.reply("Ruxsat yo‘q.");
  }

  const mode = (ctx.message.text.trim().split(/\s+/)[1] || "").toLowerCase();
  if (mode !== "on" && mode !== "off") {
    return ctx.reply("Namuna: /forcesub on yoki /forcesub off");
  }

  state.forceSubscription = mode === "on";
  saveState(state);
  await ctx.reply(`Majburiy obuna: ${state.forceSubscription ? "ON" : "OFF"}`);
});

bot.command("addchannel", async (ctx) => {
  const state = loadState();
  const actor = ensureUser(ctx, state);
  if (!actor || !["ADMIN", "SUPER_ADMIN"].includes(actor.role)) {
    return ctx.reply("Ruxsat yo‘q.");
  }

  const parts = ctx.message.text.trim().split(/\s+/);
  const chatId = parts[1];
  const url = parts[parts.length - 1];
  const title = parts.slice(2, -1).join(" ") || "Kanal";

  if (!chatId || !url || !url.startsWith("http")) {
    return ctx.reply("Namuna: /addchannel @kanal Nomi https://t.me/kanal");
  }

  state.channels.push({ chatId, title, url });
  saveState(state);
  await ctx.reply(`Kanal qo‘shildi: ${title}`);
});

bot.action("ACT_QUIZ", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("Quiz:", Markup.inlineKeyboard([[Markup.button.webApp("📚 Quiz'ni ochish", WEBAPP_URL)]]));
});

bot.action("ACT_GAMES", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("Games:", Markup.inlineKeyboard([[Markup.button.webApp("🎮 Games'ni ochish", WEBAPP_URL)]]));
});

bot.action("ACT_RANKING", async (ctx) => {
  await ctx.answerCbQuery();
  const state = loadState();
  const top = Object.values(state.users).sort((a, b) => b.score - a.score).slice(0, 10);
  await ctx.reply(top.length ? `🏆 TOP Reyting:\n${top.map((u, i) => `${i + 1}. ${u.firstName} — ${u.score} ball`).join("\n")}` : "Reyting bo‘sh.");
});

bot.action("ACT_DAILY", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("Daily Challenge:", Markup.inlineKeyboard([[Markup.button.webApp("📅 Ochish", WEBAPP_URL)]]));
});

bot.action("ACT_ACH", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("Yutuqlar: First Quiz, Quiz Master, 100 Correct Answers, 10 Wins, 7 Days Streak, Puzzle Master, Memory Master.");
});

bot.action("ACT_PROFILE", async (ctx) => {
  await ctx.answerCbQuery();
  const state = loadState();
  const user = ensureUser(ctx, state);
  if (!user) return;
  await ctx.reply(`ID: ${user.telegramId}\nRol: ${user.role}\nBall: ${user.score}`);
});

bot.action("ACT_SETTINGS", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("Settings:", Markup.inlineKeyboard([[Markup.button.webApp("⚙️ Sozlamalar", WEBAPP_URL)]]));
});

bot.launch().then(() => {
  console.log("Bot ishga tushdi. Bosh Admin ID:", SUPER_ADMIN_ID);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
