const { Client, LocalAuth } = require('whatsapp-web.js');
const TelegramBot = require('node-telegram-bot-api');

const TELEGRAM_TOKEN = '9114312124:AAGgc_8o3_j9YpxUP9CNTLVLY1-qN_wvkeU';
const bot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });

// تخزين الجلسات النشطة لكل مستخدم تليجرام
const sessions = new Map(); // chatId -> { client, phoneNumber, step }

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id,
    'أرسل رقم هاتفك بصيغة دولية بدون + مثال:\n9665xxxxxxxx\nثم اضغط /login');
});

bot.onText(/\/login/, (msg) => {
  const chatId = msg.chat.id;
  const phone = (msg.text.split(' ')[1] || '').trim();
  if (!phone) return bot.sendMessage(chatId, 'أرسل الأمر هكذا: /login 9665xxxxxxxx');
  startSession(chatId, phone);
});

async function startSession(chatId, phoneNumber) {
  if (sessions.has(chatId)) {
    try { await sessions.get(chatId).client.destroy(); } catch {}
    sessions.delete(chatId);
  }

  const client = new Client({
    authStrategy: new LocalAuth({ clientId: `tg_${chatId}` }),
    puppeteer: { headless: true, args: ['--no-sandbox'] }
  });

  sessions.set(chatId, { client, phoneNumber, step: 'init' });

  client.on('qr', (qr) => {
    bot.sendMessage(chatId, 'امسح الـ QR أو استخدم كود الهاتف عبر /code');
    qrcodeTerminal.generate(qr, { small: true });
  });

  // طلب كود التحقق عبر رسالة SMS/واتساب
  bot.onText(/\/code/, async (msg) => {
    if (msg.chat.id !== chatId) return;
    const s = sessions.get(chatId);
    if (!s) return bot.sendMessage(chatId, 'ابدأ أولاً بـ /login');
    try {
      const code = await client.requestPairingCode(s.phoneNumber);
      bot.sendMessage(chatId, `كود التحقق: *${code}*`);
    } catch (e) {
      bot.sendMessage(chatId, 'فشل طلب الكود: ' + e.message);
    }
  });

  // بعد ما يدخل المستخدم الكود، واتساب يربط الجلسة تلقائياً
  client.on('ready', () => {
    bot.sendMessage(chatId, '✅ تم ربط الحساب بنجاح. أي رسالة واردة ستُرسل هنا.');
  });

  // استقبال الرسائل الواردة وتحويلها لتليجرام
  client.on('message', async (message) => {
    const contact = await message.getContact();
    const from = contact.pushname || contact.number;
    bot.sendMessage(chatId, `📩 من ${from}:\n${message.body}`);
  });

  client.on('disconnected', (r) => {
    bot.sendMessage(chatId, '⚠️ انقطع الاتصال: ' + r);
    sessions.delete(chatId);
  });

  client.initialize();
}
