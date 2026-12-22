import { Telegraf, Markup } from "telegraf";
import fs from "node:fs";
import path from "node:path";

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  throw new Error("BOT_TOKEN muhit o‘zgaruvchisi topilmadi!");
}

const SUPER_ADMIN_ID = String(process.env.SUPER_ADMIN_ID || "7092119152");
const WEBAPP_URL = process.env.WEBAPP_URL || "https://example.com";
const DATA_FILE = path.resolve(process.cwd(), "bot-data.json");

type Role = "USER" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";

interface UserRecord {
  id: string;
  name: string;
  role: Role;
  score: number;
  level: number;
  wins: number;
  correct: number;
}

interface BotDatabase {
  forceSub: boolean;
  users: Record<string, UserRecord>;
}

function loadDatabase(): BotDatabase {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, "utf8");
      const parsed = JSON.parse(raw) as BotDatabase;
      if (parsed && parsed.users) return parsed;
    }
  } catch (err) {
    console.error("Bazani o‘qishda xato:", err);
  }

  return {
    forceSub: false,
    users: {
      [SUPER_ADMIN_ID]: {
        id: SUPER_ADMIN_ID,
        name: "Bosh Admin",
        role: "SUPER_ADMIN",
        score: 0,
        level: 1,
        wins: 0,
        correct: 0
      }
    }
  };
}

function saveDatabase(db: BotDatabase): void {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), "utf8");
}

const db = loadDatabase();

function ensureUser(id: string, firstName?: string, username?: string): UserRecord {
  const displayName = firstName || username || `User ${id}`;
  if (!db.users[id]) {
    db.users[id] = {
      id,
      name: displayName,
      role: id === SUPER_ADMIN_ID ? "SUPER_ADMIN" : "USER",
      score: 0,
      level: 1,
      wins: 0,
      correct: 0
    };
  } else if (firstName || username) {
    db.users[id].name = displayName;
  }

  if (id === SUPER_ADMIN_ID) {
    db.users[id].role = "SUPER_ADMIN";
  }

  db.users[id].level = Math.max(1, Math.floor(db.users[id].score / 120) + 1);
  saveDatabase(db);
  return db.users[id];
}

// Ballga qarab unvon/nom aniqlash
function getTitleByScore(score: number): string {
  if (score >= 1000) return "Daho";
  if (score >= 500) return "Usta";
  if (score >= 250) return "Zukko";
  if (score >= 100) return "Bilimdon";
  if (score >= 30) return "Aqlli";
  return "Yangi o‘yinchi";
}

function mainKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.webApp("🚀 Quiz & Game Web App'ni ochish", WEBAPP_URL)],
    [
      Markup.button.callback("📚 Quiz (25 kategoriya)", "tab_quiz"),
      Markup.button.callback("🎮 Games (5 o‘yin)", "tab_games")
    ],
    [
      Markup.button.callback("🏆 Ranking", "tab_ranking"),
      Markup.button.callback("📅 Daily Challenge", "tab_daily")
    ],
    [
      Markup.button.callback("🎖 Achievements", "tab_ach"),
      Markup.button.callback("👤 Profile", "tab_profile")
    ],
    [Markup.button.callback("⚙️ Settings", "tab_settings")]
  ]);
}

function formatStartText(user: UserRecord): string {
  const title = getTitleByScore(user.score);
  return [
    `Xush kelibsiz, ${user.name}!`,
    `Unvon: ${title}`,
    `Rol: ${user.role}`,
    `Ball: ${user.score} | Level: ${user.level}`
  ].join("\n");
}

const bot = new Telegraf(BOT_TOKEN);

bot.start(async (ctx) => {
  const from = ctx.from;
  const uid = String(from.id);
  const user = ensureUser(uid, from.first_name, from.username);
  await ctx.reply(formatStartText(user), mainKeyboard());
});

bot.command("profile", async (ctx) => {
  const from = ctx.from;
  const user = ensureUser(String(from.id), from.first_name, from.username);
  const title = getTitleByScore(user.score);
  await ctx.reply(
    [
      `👤 Profil: ${user.name}`,
      `🆔 ID: ${user.id}`,
      `🏅 Unvon: ${title}`,
      `🛡 Rol: ${user.role}`,
      `⭐ Ball: ${user.score} | Level: ${user.level}`,
      `🏆 G‘alabalar: ${user.wins}`
    ].join("\n"),
    mainKeyboard()
  );
});

bot.command("ranking", async (ctx) => {
  const sorted = Object.values(db.users).sort((a, b) => b.score - a.score).slice(0, 10);
  const lines = sorted.map(
    (u, i) => `${i + 1}. ${u.name} — ${u.score} ball (${getTitleByScore(u.score)})`
  );
  await ctx.reply(`🏆 Top foydalanuvchilar:\n\n${lines.join("\n") || "Hozircha bo‘sh"}`);
});

bot.command("setadmin", async (ctx) => {
  const actorId = String(ctx.from.id);
  const actor = ensureUser(actorId, ctx.from.first_name, ctx.from.username);
  if (actor.role !== "SUPER_ADMIN") {
    await ctx.reply("Faqat Bosh Admin (7092119152) rol bera oladi.");
    return;
  }

  const parts = ctx.message.text.trim().split(/\s+/);
  const targetId = parts[1];
  const newRole = (parts[2] || "ADMIN").toUpperCase() as Role;

  if (!targetId || !["USER", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(newRole)) {
    await ctx.reply("Foydalanish: /setadmin <ID> <USER|MODERATOR|ADMIN>");
    return;
  }

  if (targetId === SUPER_ADMIN_ID && newRole !== "SUPER_ADMIN") {
    await ctx.reply("Bosh Admin rolini o‘zgartirib bo‘lmaydi.");
    return;
  }

  const target = ensureUser(targetId);
  target.role = newRole;
  saveDatabase(db);
  await ctx.reply(`✅ ${targetId} uchun ${newRole} roli saqlandi.`);
});

bot.action("tab_quiz", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("📚 25 kategoriyali Quiz bo‘limini ochish uchun pastdagi Web App tugmasini bosing:", mainKeyboard());
});

bot.action("tab_games", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("🎮 5 ta o‘yin (Harflar, So‘zni top, Puzzle, X/O, Memory) Web App ichida ishlaydi:", mainKeyboard());
});

bot.action("tab_ranking", async (ctx) => {
  await ctx.answerCbQuery();
  const sorted = Object.values(db.users).sort((a, b) => b.score - a.score).slice(0, 10);
  const lines = sorted.map(
    (u, i) => `${i + 1}. ${u.name} — ${u.score} ball (${getTitleByScore(u.score)})`
  );
  await ctx.reply(`🏆 Ranking:\n\n${lines.join("\n") || "Ma'lumot yo‘q"}`);
});

bot.action("tab_daily", async (ctx) => {
  await ctx.answerCbQuery();
  const u = ensureUser(String(ctx.from.id), ctx.from.first_name, ctx.from.username);
  u.score += 35;
  u.level = Math.max(1, Math.floor(u.score / 120) + 1);
  saveDatabase(db);
  await ctx.reply(
    `📅 Kunlik topshiriq bajarildi! +35 ball qo‘shildi.\nJami ball: ${u.score} | Unvon: ${getTitleByScore(u.score)}`
  );
});

bot.action("tab_ach", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("🎖 Yutuqlar: First Quiz • Aqlli • Bilimdon • Zukko • Usta • Daho");
});

bot.action("tab_profile", async (ctx) => {
  await ctx.answerCbQuery();
  const u = ensureUser(String(ctx.from.id), ctx.from.first_name, ctx.from.username);
  await ctx.reply(formatStartText(u), mainKeyboard());
});

bot.action("tab_settings", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(`⚙️ Sozlamalar\nWeb App URL: ${WEBAPP_URL}\nMajburiy obuna: ${db.forceSub ? "ON" : "OFF"}`);
});

bot.launch().then(() => {
  console.log("Quiz & Game bot ishga tushdi.");
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
