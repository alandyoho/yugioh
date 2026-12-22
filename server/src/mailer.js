// Sends email (password-reset codes) through a Gmail account, using an app password.
//
// The settings live in data/mail.json, which only the server owner writes:
//   { "user": "yourgame@gmail.com", "appPassword": "abcd efgh ijkl mnop", "fromName": "Dungeon Dice" }
// Without that file email is off, and the app tells players to ask the owner for a reset.
// The file is read when a message is sent, so adding or changing it needs no restart.
import fs from 'node:fs';
import nodemailer from 'nodemailer';

export function createGmailMailer(configFile, { log = console } = {}) {
  let cached = null; // { mtimeMs, transport, from }

  const load = () => {
    let stat;
    try {
      stat = fs.statSync(configFile);
    } catch {
      cached = null;
      return null;
    }
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached;
    try {
      const { user, appPassword, fromName = 'Dungeon Dice' } = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (typeof user !== 'string' || typeof appPassword !== 'string' || !user || !appPassword) throw new Error('needs "user" and "appPassword"');
      const transport = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user, pass: appPassword.replace(/\s+/g, '') },
      });
      cached = { mtimeMs: stat.mtimeMs, transport, from: `"${String(fromName).replace(/"/g, '')}" <${user}>` };
      return cached;
    } catch (err) {
      log.error(`Email is off: ${configFile} couldn't be read (${err.message})`);
      cached = null;
      return null;
    }
  };

  return {
    configured: () => Boolean(load()),
    async send({ to, subject, text }) {
      const mail = load();
      if (!mail) throw new Error('Email is not set up');
      await mail.transport.sendMail({ from: mail.from, to, subject, text });
    },
  };
}

export function resetCodeEmail(code, minutes) {
  return {
    subject: `Your Dungeon Dice reset code: ${code}`,
    text: [
      `Your code to reset your Dungeon Dice password is ${code}.`,
      '',
      `Type it into the app with your new password. It works for ${minutes} minutes.`,
      '',
      "If you didn't ask for this, you can ignore this email: your password stays the same.",
    ].join('\n'),
  };
}
